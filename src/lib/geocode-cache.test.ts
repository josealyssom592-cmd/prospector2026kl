import { describe, expect, it } from "vitest";
import { geocodeCacheKey } from "./tomtom-search.functions";

describe("geocodeCacheKey", () => {
  it("normaliza país, cidade e estado sem dados da conta", () => {
    expect(geocodeCacheKey({ country: "PT", city: " Lisboa ", state: "" })).toBe("pt|lisboa|");
    expect(geocodeCacheKey({ country: "PT", city: "LISBOA", state: "" })).toBe(geocodeCacheKey({ country: "PT", city: "lisboa", state: "" }));
    expect(geocodeCacheKey({ country: "ES", city: "Lisboa", state: "" })).not.toBe(geocodeCacheKey({ country: "PT", city: "Lisboa", state: "" }));
  });
});

import { geocodeCacheTtl } from "./tomtom-search.functions";
describe("retenção do centro geocodificado", () => {
  it("desligada por padrão até confirmação dos termos da TomTom", () => {
    expect(geocodeCacheTtl({})).toBe(0);
    expect(geocodeCacheTtl({ TOMTOM_GEOCODE_CACHE_MS: "abc" })).toBe(0);
  });
  it("quando ligada, respeita o teto de 6 h", () => {
    expect(geocodeCacheTtl({ TOMTOM_GEOCODE_CACHE_MS: "60000" })).toBe(60000);
    expect(geocodeCacheTtl({ TOMTOM_GEOCODE_CACHE_MS: String(48 * 3600e3) })).toBe(6 * 3600e3);
  });
});
