/**
 * M2 — classificação de erros, envio grande demais (413) e limite de retentativas.
 * Banco em memória com respostas de erro forçadas; nenhum serviço externo.
 */
import { describe, expect, it } from "vitest";
import { A, fakeDb, lead, memoryStorage, sample, type FakeDbOptions } from "./__fixtures__/fake-db";
import { emptyCloudData, type CloudData } from "./model";
import { planSync } from "./plan";
import { applyPlan, classifyCloudError } from "./repository";
import { CloudSyncEngine, type SyncStatus } from "./sync-engine";

const kind = (error: unknown) => classifyCloudError(error).kind;

describe("M2 — classificação", () => {
  it("distingue transitório, sessão, permissão, dado, tamanho e desconhecido", () => {
    expect(kind({ message: "Request Entity Too Large", status: 413 })).toBe("too-large");
    expect(kind({ code: "PGRST100", message: "parse error", status: 400 })).toBe("invalid");
    expect(kind({ code: "PGRST102", message: "Invalid body", status: 400 })).toBe("invalid");
    expect(kind({ message: "algo estranho" })).toBe("unknown");
    expect(kind({})).toBe("unknown");
    expect(kind({ message: "Unauthorized", status: 401 })).toBe("auth");
    expect(kind({ code: "PGRST301", message: "JWT expired", status: 401 })).toBe("auth");
    expect(kind({ code: "42501", message: "permission denied for table x", status: 401 })).toBe(
      "auth",
    );
    expect(kind({ code: "42501", message: "permission denied for table x", status: 403 })).toBe(
      "forbidden",
    );
    expect(
      kind({ code: "42501", message: "new row violates row-level security policy", status: 403 }),
    ).toBe("rejected");
    expect(kind({ message: "Forbidden", status: 403 })).toBe("forbidden");
    expect(kind({ message: "Too Many Requests", status: 429 })).toBe("rate");
    expect(kind({ message: "Internal Server Error", status: 500 })).toBe("server");
    expect(kind({ message: "Bad Gateway", status: 502 })).toBe("server");
    expect(kind({ message: "Service Unavailable", status: 503 })).toBe("server");
    expect(kind({ code: "57014", message: "canceling statement due to statement timeout" })).toBe(
      "server",
    );
    expect(kind(new TypeError("Failed to fetch"))).toBe("network");
    expect(kind({ message: "TypeError: Failed to fetch", status: 0 })).toBe("network");
    expect(kind({ code: "23514", message: "check constraint", status: 400 })).toBe("rejected");
    expect(kind({ code: "23505", message: "duplicate key", status: 409 })).toBe("conflict");
    expect(kind({ message: "Not Found", status: 404 })).toBe("invalid");
  });
});

describe("M2 — 413 e falhas individuais", () => {
  it("lote grande demais é dividido até caber: tudo é salvo, nada retido", async () => {
    const db = fakeDb({
      session: { user: A },
      respond: (_t, op, rows) =>
        op === "upsert" && rows.length > 2
          ? { message: "Request Entity Too Large", status: 413 }
          : null,
    });
    const data = sample();
    data.leads = Array.from({ length: 7 }, (_, i) =>
      lead(`n${i}`, `Empresa ${i}`, `Rua ${i}, ${i}`),
    );
    data.followUps = [];
    data.sales = [];
    const { failed } = await applyPlan(db.client, A, planSync(A, null, data));
    expect(failed).toEqual([]);
    expect(db.tables.get("prospector_leads")!).toHaveLength(7);
  });

  it("uma única linha grande demais fica retida; as demais são salvas", async () => {
    const db = fakeDb({
      session: { user: A },
      respond: (_t, op, rows) =>
        op === "upsert" && rows.some((r) => String(r["notes"] ?? "").length > 100)
          ? { message: "Request Entity Too Large", status: 413 }
          : null,
    });
    const data = sample();
    data.leads[0]!.notes = "x".repeat(500);
    const { failed } = await applyPlan(db.client, A, planSync(A, null, data));
    const big = failed.filter((f) => f.code === "413");
    expect(big.map((f) => [f.key.split(":")[0], f.kind])).toEqual([["leads", "rejected"]]);
    // Os filhos do lead retido (histórico/follow-up) aguardam o pai: recusa por chave estrangeira.
    expect(failed.filter((f) => f.code !== "413").every((f) => f.code === "23503")).toBe(true);
    expect(db.tables.get("prospector_leads")!.map((r) => r["id"])).toEqual(["t1"]);
  });
});

function engineWith(options: FakeDbOptions) {
  const timers: { fn: () => void; ms: number }[] = [];
  const statuses: SyncStatus[] = [];
  const notes: string[] = [];
  const state = { data: emptyCloudData() as CloudData };
  const db = fakeDb(options);
  const engine = new CloudSyncEngine({
    userId: A,
    client: db.client,
    storage: memoryStorage(),
    sessionUserId: async () => A,
    read: () => state.data,
    write: (data) => {
      state.data = structuredClone(data);
    },
    onStatus: (status) => statuses.push(status),
    onRemoteLoaded: () => {},
    notify: (m) => notes.push(m),
    setTimer: (fn, ms) => {
      const timer = { fn, ms };
      timers.push(timer);
      return timer;
    },
    clearTimer: (h) => {
      const i = timers.indexOf(h as never);
      if (i >= 0) timers.splice(i, 1);
    },
  });
  /** Executa os temporizadores pendentes (retentativas) até não haver mais ou atingir o limite. */
  const drain = async (max = 10) => {
    let runs = 0;
    while (timers.length && runs < max) {
      const due = timers.splice(0);
      for (const t of due) t.fn();
      await engine.sync();
      runs++;
    }
    return runs;
  };
  return { db, engine, state, statuses, notes, timers, drain };
}

describe("M2 — retentativas", () => {
  const edit = (state: { data: CloudData }) => {
    const next = structuredClone(state.data);
    next.leads.unshift(lead("t9", "Navalha Nova", "Rua Bahia, 9"));
    state.data = next;
  };

  it("erro permanente (PGRST1xx): poucas tentativas, aviso único e alterações preservadas", async () => {
    let failing = true;
    const ctx = engineWith({
      session: { user: A },
      respond: (_t, op) =>
        failing && op === "upsert"
          ? { code: "PGRST102", message: "Invalid body", status: 400 }
          : null,
    });
    await ctx.engine.connect();
    edit(ctx.state);
    expect(await ctx.engine.sync()).toBe(false);
    const retries = await ctx.drain(20);
    expect(retries).toBeLessThanOrEqual(3);
    expect(ctx.timers).toHaveLength(0); // parou de tentar sozinho
    expect(ctx.statuses.at(-1)).toBe("error");
    expect(ctx.notes).toHaveLength(1);
    expect(ctx.notes[0]).toMatch(/continuam guardadas/);
    expect(ctx.engine.hasPending()).toBe(true);
    expect(ctx.state.data.leads.some((l) => l.id === "t9")).toBe(true);
    // A pessoa toca em "Falha ao salvar" depois que o problema foi resolvido.
    failing = false;
    ctx.engine.retryNow();
    await ctx.drain();
    expect(ctx.db.tables.get("prospector_leads")!.map((r) => r["id"])).toEqual(["t9"]);
    expect(ctx.engine.hasPending()).toBe(false);
  });

  it("erro sem código e sem status também tem retentativas limitadas", async () => {
    const ctx = engineWith({
      session: { user: A },
      respond: (_t, op) => (op === "upsert" ? { message: "erro estranho", status: 418 } : null),
    });
    await ctx.engine.connect();
    edit(ctx.state);
    await ctx.engine.sync();
    expect(await ctx.drain(20)).toBeLessThanOrEqual(3);
    expect(ctx.timers).toHaveLength(0);
    expect(ctx.engine.hasPending()).toBe(true);
  });

  for (const [label, status] of [
    ["429", 429],
    ["5xx", 503],
  ] as const) {
    it(`${label} é transitório: continua tentando e salva quando o servidor volta`, async () => {
      let failures = 0;
      const ctx = engineWith({
        session: { user: A },
        respond: (_t, op) =>
          op === "upsert" && failures++ < 6 ? { message: "temporário", status } : null,
      });
      await ctx.engine.connect();
      edit(ctx.state);
      await ctx.engine.sync();
      await ctx.drain(20);
      expect(ctx.notes).toEqual([]);
      expect(ctx.db.tables.get("prospector_leads")!.map((r) => r["id"])).toEqual(["t9"]);
    });
  }

  it("401 é sessão, não registro inválido: nada retido e envio repetido", async () => {
    let expired = true;
    const ctx = engineWith({
      session: { user: A },
      respond: (_t, op) =>
        expired && op === "upsert" ? { message: "Unauthorized", status: 401 } : null,
    });
    await ctx.engine.connect();
    edit(ctx.state);
    await ctx.engine.sync();
    await ctx.drain(5);
    expect(ctx.engine.held.size).toBe(0);
    expect(ctx.statuses.at(-1)).toBe("offline");
    expect(ctx.timers.length).toBe(1); // continua tentando
    expired = false;
    await ctx.drain();
    expect(ctx.db.tables.get("prospector_leads")!.map((r) => r["id"])).toEqual(["t9"]);
  });

  it("falha de rede: continua tentando sem limite e envia ao reconectar", async () => {
    let offline = true;
    const ctx = engineWith({ session: { user: A }, offline: () => offline });
    offline = false;
    await ctx.engine.connect();
    offline = true;
    edit(ctx.state);
    await ctx.engine.sync();
    await ctx.drain(8);
    expect(ctx.timers.length).toBe(1);
    expect(ctx.notes).toEqual([]);
    offline = false;
    await ctx.drain();
    expect(ctx.db.tables.get("prospector_leads")!.map((r) => r["id"])).toEqual(["t9"]);
  });

  it("403 de permissão: retentativas limitadas e mensagem pedindo ação", async () => {
    const ctx = engineWith({
      session: { user: A },
      respond: (_t, op) =>
        op === "upsert"
          ? { code: "42501", message: "permission denied for table prospector_leads", status: 403 }
          : null,
    });
    await ctx.engine.connect();
    edit(ctx.state);
    await ctx.engine.sync();
    await ctx.drain(20);
    expect(ctx.timers).toHaveLength(0);
    expect(ctx.notes[0]).toMatch(/permissão/);
    expect(ctx.engine.held.size).toBe(0);
    expect(ctx.engine.hasPending()).toBe(true);
  });
});

it("dados de exemplo continuam válidos para o restante da suíte", async () => {
  const db = fakeDb({ session: { user: A } });
  const { failed } = await applyPlan(db.client, A, planSync(A, null, sample()));
  expect(failed).toEqual([]);
});
