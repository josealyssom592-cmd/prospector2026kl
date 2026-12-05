import { describe, expect, it } from "vitest";
import { backoffDelay, createProviderGuard, ProviderGuardError, providerLimitsFromEnv } from "./provider-guard";
import { formatUnlockAt, quotaBlockedMessage, releaseSearchUnit, reserveSearchUnit, type Rpc } from "./search-quota";

function fakeRpc(answers: Record<string, unknown[]>) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc: Rpc = async (fn, args) => {
    calls.push({ fn, args });
    const queue = answers[fn] ?? [];
    const data = queue.length > 1 ? queue.shift() : queue[0];
    return { data: data ?? null, error: null };
  };
  return { rpc, calls };
}

const noSleep = async () => {};
const response = (status: number, headers: Record<string, string> = {}) => new Response(status === 200 ? "{}" : "erro", { status, headers });

describe("proteção do provedor", () => {
  it("faz retry com backoff em 5xx e informa falha ao circuit breaker", async () => {
    const { rpc, calls } = fakeRpc({ reserve_provider_slots: [{ status: "ok", first_wait_ms: 0, interval_ms: 250 }], report_provider_result: [null] });
    const statuses = [503, 500, 200];
    const guard = createProviderGuard({ rpc, perSecond: 4, perDay: 100, sleep: noSleep, random: () => 0, fetchImpl: async () => response(statuses.shift() ?? 200) });
    const res = await guard.fetch("https://example.invalid");
    expect(res.status).toBe(200);
    expect(guard.stats).toMatchObject({ calls: 3, retries: 2, failures: 2 });
    expect(calls.filter((c) => c.fn === "report_provider_result").map((c) => c.args["p_ok"])).toEqual([false, false, true]);
  });

  it("429 faz retry mas não abre o circuito", async () => {
    const { rpc, calls } = fakeRpc({ reserve_provider_slots: [{ status: "ok", first_wait_ms: 0, interval_ms: 250 }] });
    const guard = createProviderGuard({ rpc, perSecond: 4, perDay: 100, retries: 1, sleep: noSleep, fetchImpl: async () => response(429, { "retry-after": "1" }) });
    const res = await guard.fetch("https://example.invalid");
    expect(res.status).toBe(429);
    expect(calls.some((c) => c.fn === "report_provider_result" && c.args["p_ok"] === false)).toBe(false);
  });

  it("fila FIFO: espera o horário reservado no banco e recusa na hora quando a fila está cheia", async () => {
    let clock = 0;
    const { rpc, calls } = fakeRpc({ reserve_provider_slots: [{ status: "ok", first_wait_ms: 700, interval_ms: 250 }] });
    const guard = createProviderGuard({ rpc, perSecond: 4, perDay: 100, sleep: async (ms) => { clock += ms; }, now: () => clock, fetchImpl: async () => response(200) });
    await expect(guard.fetch("https://example.invalid")).resolves.toHaveProperty("status", 200);
    expect(clock).toBe(700);
    expect(guard.stats.queuedWaits).toBe(1);
    expect(calls[0]?.args).toMatchObject({ p_count: 1, p_per_second: 4, p_max_wait_ms: 12000 });

    let fetched = 0;
    const busy = fakeRpc({ reserve_provider_slots: [{ status: "busy", retry_after_ms: 900 }] });
    const blocked = createProviderGuard({ rpc: busy.rpc, perSecond: 4, perDay: 100, sleep: async () => { throw new Error("não deve esperar"); }, fetchImpl: async () => { fetched += 1; return response(200); } });
    await expect(blocked.fetch("https://example.invalid")).rejects.toMatchObject({ code: "busy" });
    expect(fetched).toBe(0);
  });

  it("admit reserva as 2 chamadas da pesquisa de uma vez (tudo ou nada)", async () => {
    let clock = 1000;
    const { rpc, calls } = fakeRpc({ reserve_provider_slots: [{ status: "ok", first_wait_ms: 0, interval_ms: 250 }] });
    const waits: number[] = [];
    const guard = createProviderGuard({ rpc, perSecond: 4, perDay: 100, sleep: async (ms) => { waits.push(ms); clock += ms; }, now: () => clock, fetchImpl: async () => response(200) });
    await guard.admit(2);
    await guard.fetch("https://example.invalid/geocode");
    await guard.fetch("https://example.invalid/search");
    expect(calls.filter((c) => c.fn === "reserve_provider_slots").map((c) => c.args["p_count"])).toEqual([2]);
    expect(waits).toEqual([250]);

    const full = fakeRpc({ reserve_provider_slots: [{ status: "busy" }] });
    const rejected = createProviderGuard({ rpc: full.rpc, perSecond: 4, perDay: 100, fetchImpl: async () => response(200) });
    await expect(rejected.admit(2)).rejects.toMatchObject({ code: "busy" });
  });

  it("circuito aberto e teto diário bloqueiam sem chamar o provedor", async () => {
    let fetched = 0;
    for (const state of ["open", "daily"] as const) {
      const { rpc } = fakeRpc({ reserve_provider_slots: [{ status: state }] });
      const guard = createProviderGuard({ rpc, perSecond: 4, perDay: 100, fetchImpl: async () => { fetched += 1; return response(200); } });
      await expect(guard.fetch("https://example.invalid")).rejects.toBeInstanceOf(ProviderGuardError);
    }
    expect(fetched).toBe(0);
  });

  it("falha fechada quando o banco do limitador não responde", async () => {
    const rpc: Rpc = async () => ({ data: null, error: { message: "down" } });
    const guard = createProviderGuard({ rpc, perSecond: 4, perDay: 100, fetchImpl: async () => response(200) });
    await expect(guard.fetch("https://example.invalid")).rejects.toMatchObject({ code: "busy" });
  });

  it("backoff exponencial limitado, com jitter, e respeita Retry-After", () => {
    expect(backoffDelay(0, () => 0)).toBe(300);
    expect(backoffDelay(1, () => 0)).toBe(600);
    expect(backoffDelay(5, () => 0.99)).toBeLessThanOrEqual(2250);
    expect(backoffDelay(0, () => 0, 2)).toBe(2000);
    expect(providerLimitsFromEnv({})).toEqual({ perSecond: 4, perDay: 2000, maxQueueMs: 12000 });
    expect(providerLimitsFromEnv({ TOMTOM_MAX_QPS: "2", TOMTOM_DAILY_CAP: "abc" })).toEqual({ perSecond: 2, perDay: 2000, maxQueueMs: 12000 });
  });
});

describe("lote de 10 pesquisas", () => {
  it("interpreta bloqueio com horário de desbloqueio em Brasília", async () => {
    const { rpc } = fakeRpc({ reserve_search: [{ ok: false, reason: "blocked", used: 10, limit: 10, unlock_at: "2026-12-05T19:30:00+00:00" }] });
    const result = await reserveSearchUnit(rpc, "u", "r", { category: "barbearia" });
    expect(result).toMatchObject({ ok: false, reason: "blocked", used: 10, unlockAt: "2026-12-05T19:30:00+00:00" });
    // 19:30 UTC = 16:30 em Brasília (exemplo obrigatório: atingiu 10/10 em 04/12 16:30 → libera 05/12 16:30).
    expect(formatUnlockAt("2026-12-05T19:30:00+00:00")).toBe("05/12/2026 às 16:30");
    if (!result.ok) expect(quotaBlockedMessage(result)).toContain("05/12/2026 às 16:30");
  });

  it("envia os parâmetros da pesquisa e trata falha do banco como indisponível", async () => {
    const { rpc, calls } = fakeRpc({ reserve_search: [{ ok: true, used: 3, limit: 10, replay: false }] });
    await expect(reserveSearchUnit(rpc, "u", "r", { country: "PT", category: "barbearia", city: "Lisboa" })).resolves.toMatchObject({ ok: true, used: 3 });
    expect(calls[0]?.args).toMatchObject({ p_user: "u", p_request: "r", p_country: "PT", p_city: "Lisboa", p_term: null });
    const down: Rpc = async () => ({ data: null, error: { message: "x" } });
    await expect(reserveSearchUnit(down, "u", "r", { category: "x" })).resolves.toMatchObject({ ok: false, reason: "unavailable" });
    await expect(releaseSearchUnit(down, "u", "r", "rede")).resolves.toBeNull();
  });
});
