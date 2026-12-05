import { describe, expect, it } from "vitest";
import { nextBatchAction, RESULT_BATCH, revealMore, stableOrder } from "./result-batches";

/** Simula a rolagem até o fim: cada chegada ao final executa a ação decidida. */
function scrollThrough(total: number, pageSize: number) {
  let available = Math.min(total, pageSize);
  let visible = Math.min(available, RESULT_BATCH);
  const shown = [visible];
  let fetches = 0;
  for (let guard = 0; guard < 50; guard++) {
    const action = nextBatchAction({ visible, available, hasMorePages: available < total, loading: false, error: false });
    if (action === "end") break;
    if (action === "reveal") { visible = revealMore(visible, available); shown.push(visible); }
    if (action === "fetch") { fetches++; available = Math.min(total, available + pageSize); }
  }
  return { shown, fetches };
}

describe("lotes de 30 resultados", () => {
  it("90 resultados: 30 + 30 + 30", () => {
    expect(scrollThrough(90, 100)).toEqual({ shown: [30, 60, 90], fetches: 0 });
  });
  it("50 resultados: 30 + 20, sem placeholders", () => {
    expect(scrollThrough(50, 100).shown).toEqual([30, 50]);
  });
  it("18 resultados: somente 18 e fim", () => {
    expect(scrollThrough(18, 100).shown).toEqual([18]);
    expect(nextBatchAction({ visible: 18, available: 18, hasMorePages: false, loading: false, error: false })).toBe("end");
  });
  it("só pede nova página real quando os já recebidos acabaram", () => {
    const r = scrollThrough(250, 100);
    expect(r.fetches).toBe(2);
    expect(r.shown.at(-1)).toBe(250);
    expect(new Set(r.shown).size).toBe(r.shown.length);
  });
  it("não dispara pedido paralelo nem repete sozinho após erro", () => {
    expect(nextBatchAction({ visible: 100, available: 100, hasMorePages: true, loading: true, error: false })).toBe("wait");
    expect(nextBatchAction({ visible: 100, available: 100, hasMorePages: true, loading: false, error: true })).toBe("wait");
  });
  it("ordem estável: página nova entra depois da já exibida", () => {
    const rank = new Map<string, number>();
    const byScore = (a: { id: string; s: number }, b: { id: string; s: number }) => b.s - a.s;
    const first = stableOrder([{ id: "a", s: 1 }, { id: "b", s: 5 }], rank, byScore).map((x) => x.id);
    expect(first).toEqual(["b", "a"]);
    const second = stableOrder([{ id: "a", s: 1 }, { id: "b", s: 5 }, { id: "c", s: 9 }, { id: "d", s: 2 }], rank, byScore).map((x) => x.id);
    expect(second).toEqual(["b", "a", "c", "d"]);
  });
});
