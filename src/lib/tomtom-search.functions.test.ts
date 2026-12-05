import { describe, expect, it } from "vitest";
import { buildTomTomSearchUrl, getTomTomPageProgress, poiCategory } from "./tomtom-search.functions";

describe("consultas globais TomTom", () => {
  it.each([
    ["BR", "barbearia", "Campinas", "pt-BR"],
    ["PT", "barbearia", "Lisboa", "pt-PT"],
    ["IE", "restaurant", "Dublin", "en-GB"],
    ["FR", "restaurant", "Paris", "fr-FR"],
    ["IT", "ristorante", "Roma", "it-IT"],
    ["MX", "restaurante", "Ciudad de México", "es-419"],
    ["ES", "restaurante", "Madrid", "es-ES"],
  ])("direciona a consulta %s para o país e idioma do destino", (country, term, city, language) => {
    const url = new URL(buildTomTomSearchUrl({ country: country as "BR", category: term, city, limit: 20 }, "test-key"));
    expect(url.hostname).toBe("api.tomtom.com");
    expect(url.pathname).toContain("/search/2/poiSearch/");
    expect(url.searchParams.get("countrySet")).toBe(country);
    expect(url.searchParams.get("language")).toBe(language);
    expect(url.searchParams.get("key")).toBe("test-key");
    expect(url.searchParams.has("idxSet")).toBe(false);
    expect(decodeURIComponent(url.pathname)).toContain(city);
  });

  it("sempre envia countrySet: o padrão é o Brasil", () => {
    const url = new URL(buildTomTomSearchUrl({ country: "BR", category: "hotels", city: "", state: "", limit: 5 }, "key"));
    expect(url.searchParams.get("countrySet")).toBe("BR");
  });

  it("usa limite máximo de 100 e codifica nomes de empresas", () => {
    const url = new URL(buildTomTomSearchUrl({ country: "PT", category: "shop", term: "Café São João & Filhos", city: "Lisboa", limit: 100 }, "key"));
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

describe("busca ancorada no centro da cidade", () => {
  it("com centro conhecido, consulta só o termo e filtra por lat/lon + raio em pt-BR", () => {
    const url = new URL(buildTomTomSearchUrl({ category: "barbearia", city: "Campinas", state: "SP", country: "BR" }, "k", { lat: -22.9, lon: -47.06 }));
    expect(decodeURIComponent(url.pathname)).toMatch(/\/barbearia\.json$/);
    expect(url.searchParams.get("lat")).toBe("-22.9");
    expect(url.searchParams.get("lon")).toBe("-47.06");
    expect(Number(url.searchParams.get("radius"))).toBeGreaterThan(0);
    expect(url.searchParams.get("language")).toBe("pt-BR");
    expect(url.searchParams.get("countrySet")).toBe("BR");
  });

  it("sem centro, mantém a cidade no texto e não envia raio", () => {
    const url = new URL(buildTomTomSearchUrl({ category: "barbearia", city: "Campinas", state: "SP", country: "BR" }, "k", null));
    expect(decodeURIComponent(url.pathname)).toContain("barbearia Campinas SP");
    expect(url.searchParams.has("radius")).toBe(false);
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

describe("categoria no idioma do destino", () => {
  it("usa o nome localizado da classificação quando a TomTom o envia", () => {
    const poi = { categories: ["hairdressers barbers"], classifications: [{ code: "HAIRDRESSER", names: [{ nameLocale: "en-US", name: "hairdressers barbers" }, { nameLocale: "pt-BR", name: "cabeleireiro" }] }] };
    expect(poiCategory(poi, "pt-BR")).toBe("cabeleireiro");
    expect(poiCategory(poi, "pt-PT")).toBe("cabeleireiro");
  });
  it("sem nome localizado traduz as categorias em inglês da API real", () => {
    expect(poiCategory({ categories: ["hairdressers barbers"] }, "pt-BR")).toBe("Cabeleireiro / barbearia");
    expect(poiCategory({ categories: ["mediterranean", "restaurant"] }, "pt-PT")).toBe("Restaurante");
    expect(poiCategory({ categories: ["beauty salon"] }, "pt-BR")).toBe("Salão de beleza / estética");
    expect(poiCategory({ categories: ["café pub"] }, "pt-BR")).not.toBeNull();
  });
  it("categoria desconhecida: usa a categoria pesquisada; sem ela, a bruta", () => {
    expect(poiCategory({ categories: ["xyz unknown"] }, "pt-BR", "Açaiteria")).toBe("Açaiteria");
    expect(poiCategory({ categories: ["xyz unknown"] }, "pt-BR", null)).toBe("xyz unknown");
    expect(poiCategory(undefined, "pt-BR")).toBeNull();
  });
});
