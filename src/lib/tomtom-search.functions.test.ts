import { describe, expect, it } from "vitest";
import { buildTomTomSearchUrl, getTomTomPageProgress } from "./tomtom-search.functions";

describe("consultas globais TomTom", () => {
  it.each([
    ["BR", "restaurantes", "São Paulo", "Brazil"],
    ["US", "restaurants", "New York", "United States"],
    ["GB", "barbers", "London", "United Kingdom"],
    ["PT", "clínicas", "Lisboa", "Portugal"],
    ["JP", "ジム", "東京", "Japan"],
    ["CA", "businesses", "Toronto", "Canada"],
  ])("direciona a consulta %s para a região informada", (country, term, city) => {
    const url = new URL(buildTomTomSearchUrl({ country, category: term, city, limit: 20 }, "test-key"));
    expect(url.hostname).toBe("api.tomtom.com");
    expect(url.pathname).toContain("/search/2/poiSearch/");
    expect(url.searchParams.get("countrySet")).toBe(country);
    expect(url.searchParams.get("key")).toBe("test-key");
    expect(url.searchParams.has("idxSet")).toBe(false);
    expect(decodeURIComponent(url.pathname)).toContain(city);
  });

  it("não força país quando a pesquisa é global", () => {
    const url = new URL(buildTomTomSearchUrl({ category: "hotels", city: "", state: "", limit: 5 }, "key"));
    expect(url.searchParams.has("countrySet")).toBe(false);
  });

  it("usa limite máximo de 100 e codifica nomes de empresas", () => {
    const url = new URL(buildTomTomSearchUrl({ category: "shop", term: "Café São João & Filhos", city: "Lisboa", limit: 100 }, "key"));
    expect(url.searchParams.get("limit")).toBe("100");
    expect(url.pathname).toContain(encodeURIComponent("Café São João & Filhos Lisboa"));
  });

  it.each(["micropigmentação", "salão de beleza"])("constrói busca real para o termo %s sem inventar resultados", (term) => {
    const url = new URL(buildTomTomSearchUrl({ category: term, term, city: "São Paulo", state: "SP", country: "BR", limit: 100 }, "test-key"));
    expect(decodeURIComponent(url.pathname)).toContain(`${term} São Paulo SP`);
    expect(url.searchParams.get("limit")).toBe("100");
    expect(url.searchParams.get("ofs")).toBe("0");
  });
});

describe("paginação oficial da Search API v2", () => {
  it("avança pelo offset retornado e mantém continuidade com resultados disponíveis", () => {
    expect(getTomTomPageProgress({ totalResults: 245, numResults: 100, offset: 0 }, 0, 100)).toEqual({ offset: 0, numResults: 100, totalResults: 245, nextOffset: 100, hasMore: true });
    expect(getTomTomPageProgress({ totalResults: 245, numResults: 100, offset: 100 }, 100, 100).nextOffset).toBe(200);
    expect(getTomTomPageProgress({ totalResults: 245, numResults: 45, offset: 200 }, 200, 45).hasMore).toBe(false);
  });

  it("para no teto de offset da Search API em vez de pedir uma página recusada", () => {
    expect(getTomTomPageProgress({ totalResults: 5000, numResults: 100, offset: 1800 }, 1800, 100).hasMore).toBe(true);
    expect(getTomTomPageProgress({ totalResults: 5000, numResults: 100, offset: 1900 }, 1900, 100).hasMore).toBe(false);
  });

  it("usa o offset do cursor verificado na URL", () => {
    const url = new URL(buildTomTomSearchUrl({ category: "barbearia", city: "Londrina", country: "BR", offset: 200 }, "k"));
    expect(url.searchParams.get("ofs")).toBe("200");
  });

  it("não repete indefinidamente página vazia e recorre aos dados recebidos quando summary falta", () => {
    expect(getTomTomPageProgress({ totalResults: 10, numResults: 0, offset: 10 }, 10, 0).hasMore).toBe(false);
    expect(getTomTomPageProgress(undefined, 20, 5)).toEqual({ offset: 20, numResults: 5, totalResults: 25, nextOffset: 25, hasMore: false });
  });
});
