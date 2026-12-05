import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAP_KEY_MISSING_MESSAGE, mapUnavailableReason, tomtomRasterStyle } from "./map-config";

describe("mapa TomTom (MapLibre + blocos raster)", () => {
  it("sem chave pública o mapa fica desativado com aviso", () => {
    expect(mapUnavailableReason(undefined)).toBe(MAP_KEY_MISSING_MESSAGE);
    expect(mapUnavailableReason("  ")).toBe(MAP_KEY_MISSING_MESSAGE);
    expect(mapUnavailableReason("pub-key")).toBeNull();
  });
  it("monta blocos da Map Display API com a chave pública codificada", () => {
    const style = tomtomRasterStyle(" a b&c ");
    const url = style.sources.tomtom.tiles[0] ?? "";
    expect(url.startsWith("https://api.tomtom.com/map/1/tile/basic/main/{z}/{x}/{y}.png?")).toBe(true);
    expect(url).toContain("key=a%20b%26c");
    expect(style.sources.tomtom.attribution).toContain("TomTom");
  });
  it("o cliente do mapa não usa a chave da Search API nem o SDK descontinuado", () => {
    const source = readFileSync("src/components/prospector/ResultsMap.tsx", "utf8");
    expect(source).toContain("VITE_TOMTOM_MAP_KEY");
    expect(source).not.toMatch(/TOMTOM_API_KEY|web-sdk-maps/);
  });
});
