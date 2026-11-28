import { describe, expect, it } from "vitest";
import { buildTomTomSearchUrl } from "./tomtom-search.functions";

describe("consultas globais TomTom", () => {
  it.each([
    ["BR", "restaurantes", "São Paulo", "Brazil"],
    ["US", "restaurants", "New York", "United States"],
    ["GB", "barbers", "London", "United Kingdom"],
    ["PT", "clínicas", "Lisboa", "Portugal"],
    ["JP", "ジム", "東京", "Japan"],
    ["CA", "businesses", "Toronto", "Canada"],
  ])("direciona a consulta %s para a região informada", (country, term, city, _name) => {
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

  it("mantém limites válidos de quantidade e codifica nomes de empresas", () => {
    const url = new URL(buildTomTomSearchUrl({ category: "shop", term: "Café São João & Filhos", city: "Lisboa", limit: 100 }, "key"));
    expect(url.searchParams.get("limit")).toBe("100");
    expect(url.pathname).toContain(encodeURIComponent("Café São João & Filhos Lisboa"));
  });
});
