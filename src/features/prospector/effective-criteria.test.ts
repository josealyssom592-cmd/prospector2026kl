import { describe, expect, it, vi } from "vitest";
import { effectiveCategory, searchLabel } from "./effective-criteria";
import { searchSelectedCategories } from "./category-search";
import { reserveSearchUnit } from "@/lib/search-quota";
import { buildTomTomSearchUrl } from "@/lib/tomtom-search.functions";

describe("critério efetivo: termo livre prevalece sobre a categoria", () => {
  const withTerm = { category: "Açaiteria", term: "padaria", country: "BR" as const, state: "SP" };
  it("busca, histórico e rótulo usam o mesmo critério", async () => {
    // Busca: a URL da TomTom pesquisa só o termo.
    const url = decodeURIComponent(buildTomTomSearchUrl(withTerm as never, "k", { lat: 0, lon: 0 }));
    expect(url).toContain("/poiSearch/padaria.json");
    expect(url).not.toContain("Açaiteria");
    // Histórico no banco: categoria nula quando o termo prevalece.
    const rpc = vi.fn(async () => ({ data: { ok: true, used: 1, limit: 10 }, error: null }));
    await reserveSearchUnit(rpc as never, "u", "r", withTerm);
    expect((rpc.mock.calls[0] as unknown as [string, Record<string, unknown>])[1]["p_category"]).toBeNull();
    // Rótulo local.
    expect(searchLabel(withTerm)).toBe("padaria em SP");
    expect(effectiveCategory(withTerm)).toBeNull();
    // Uma única pesquisa, mesmo com várias categorias marcadas.
    const run = vi.fn(async () => {});
    await searchSelectedCategories(["Açaiteria", "Barbearia"], { country: "BR", city: "", state: "SP", term: "padaria" }, run);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("sem termo: categorias selecionadas continuam valendo, uma pesquisa por categoria", async () => {
    expect(effectiveCategory({ category: "barbearia" })).toBe("barbearia");
    expect(searchLabel({ category: "barbearia", city: "Campinas" })).toBe("barbearia em Campinas");
    const run = vi.fn(async () => {});
    await searchSelectedCategories(["barbearia", "padaria"], { country: "BR", city: "Campinas", state: "SP" }, run);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
