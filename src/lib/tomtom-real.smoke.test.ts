/**
 * Smoke controlado com a API real da TomTom (não roda por padrão).
 * Rodar só com TOMTOM_REAL_SMOKE=1 e TOMTOM_API_KEY no ambiente do processo (a chave nunca é impressa).
 * Não usa Supabase nem cota de nenhum usuário: chama o núcleo da busca diretamente.
 * Custo: ~10 chamadas à TomTom.
 */
import { describe, expect, it } from "vitest";
import { runTomTomSearch } from "./tomtom-search.functions";
import { deriveCursorKey, searchCriteriaHash, signSearchCursor, verifySearchCursor, SEARCH_CURSOR_TTL_MS } from "./search-cursor.server";
import { planSearchAreas } from "./search-areas";
import { BRAZILIAN_STATES } from "@/data/brazil";

const key = process.env["TOMTOM_API_KEY"] ?? "";
const enabled = process.env["TOMTOM_REAL_SMOKE"] === "1" && key.length > 10 && key !== "disabled";
const run = enabled ? describe : describe.skip;
const USER = "smoke-sintetico";

async function setup(data: Record<string, unknown>) {
  const cursorKey = await deriveCursorKey("segredo-smoke-sintetico");
  const q = await searchCriteriaHash(data as never);
  const admitted: number[] = [];
  return { cursorKey, q, admitted, admit: async (n: number) => { admitted.push(n); }, cursor: { signSearchCursor, SEARCH_CURSOR_TTL_MS } };
}

run("TomTom real (smoke controlado)", () => {
  it("busca por estado: 1ª cidade, próxima página e próxima cidade, só empresas do estado", async () => {
    const data = { country: "BR" as const, category: "barbearia", state: "SP", city: "", limit: 30 };
    const s = await setup(data);
    const areas = planSearchAreas(data)!;
    const first = await runTomTomSearch(data as never, key, fetch, 0, null, USER, s.q, s.cursorKey, s.cursor, s.admit, 0);
    if (!first.ok) throw new Error(`falhou: ${first.code} ${first.message}`);
    const spName = BRAZILIAN_STATES.SP.name ?? "São Paulo";
    expect(first.outcome.businesses.length).toBeGreaterThan(0);
    for (const b of first.outcome.businesses) {
      expect(b.name.trim()).not.toBe("");
      expect(Number.isFinite(b.latitude) && Number.isFinite(b.longitude)).toBe(true);
      if (b.state) expect([spName, "SP"]).toContain(b.state);
    }
    expect(first.outcome.areaLabel).toContain(areas[0]!);
    expect(first.outcome.nextPageToken).toBeTruthy();
    const c1 = await verifySearchCursor(first.outcome.nextPageToken!, s.cursorKey, { userId: USER, queryHash: s.q });
    if (!c1.ok) throw new Error("cursor inválido");

    // Próxima página: mesma cidade (offset) ou próxima cidade (a); nunca repete empresas.
    const next = await runTomTomSearch({ ...data, pageToken: "x" } as never, key, fetch, c1.payload.o, c1.payload.lat != null ? { lat: c1.payload.lat, lon: c1.payload.lon! } : null, USER, s.q, s.cursorKey, s.cursor, s.admit, c1.payload.a ?? 0);
    if (!next.ok) throw new Error(`continuação falhou: ${next.code} ${next.message}`);
    const ids = new Set(first.outcome.businesses.map((b) => b.id));
    expect(next.outcome.businesses.some((b) => !ids.has(b.id))).toBe(true);

    // Salto direto para a 2ª cidade (como o cursor faz ao esgotar a 1ª).
    const second = await runTomTomSearch({ ...data, pageToken: "x" } as never, key, fetch, 0, null, USER, s.q, s.cursorKey, s.cursor, s.admit, 1);
    if (!second.ok) throw new Error(`2ª cidade falhou: ${second.code} ${second.message}`);
    expect(second.outcome.areaLabel).toContain(areas[1]!);
    expect(second.outcome.businesses.length).toBeGreaterThan(0);
    console.info("[smoke] estado SP:", { cidade1: first.outcome.businesses.length, continuacao: next.outcome.businesses.length, cidade2: second.outcome.businesses.length, chamadasAdmitidas: s.admitted, categoria: first.outcome.businesses[0]?.category });
  }, 60_000);

  it("cidade com termo livre e destino fora do Brasil (Portugal)", async () => {
    const br = { country: "BR" as const, category: "Açaiteria", term: "padaria", state: "SP", city: "Campinas", limit: 20 };
    const s1 = await setup(br);
    const r1 = await runTomTomSearch(br as never, key, fetch, 0, null, USER, s1.q, s1.cursorKey, s1.cursor, s1.admit, 0);
    if (!r1.ok) throw new Error(`termo falhou: ${r1.code} ${r1.message}`);
    expect(r1.outcome.businesses.length).toBeGreaterThan(0);

    const pt = { country: "PT" as const, category: "restaurante", state: "Lisboa", city: "Lisboa", limit: 20 };
    const s2 = await setup(pt);
    const r2 = await runTomTomSearch(pt as never, key, fetch, 0, null, USER, s2.q, s2.cursorKey, s2.cursor, s2.admit, 0);
    if (!r2.ok) throw new Error(`Portugal falhou: ${r2.code} ${r2.message}`);
    expect(r2.outcome.businesses.length).toBeGreaterThan(0);
    for (const b of r2.outcome.businesses) expect(b.country ?? "PT").toBe("PT");
    console.info("[smoke] termo Campinas:", r1.outcome.businesses.length, "· Lisboa:", r2.outcome.businesses.length, "· exemplo:", r2.outcome.businesses[0]?.category);
  }, 60_000);
});
