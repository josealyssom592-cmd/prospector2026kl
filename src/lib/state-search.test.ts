import { describe, expect, it } from "vitest";
import { runTomTomSearch } from "./tomtom-search.functions";
import { belongsToState, MAX_SEARCH_AREAS, planSearchAreas } from "./search-areas";
import { deriveCursorKey, searchCriteriaHash, signSearchCursor, verifySearchCursor, SEARCH_CURSOR_TTL_MS } from "./search-cursor.server";

const poi = (id: string, city: string, state = "São Paulo") => ({ id, poi: { name: `Empresa ${id}`, phone: "+55 11 90000-0000" }, address: { municipality: city, countrySubdivision: state, countryCode: "BR", freeformAddress: `Rua X, ${city}` }, position: { lat: -23, lon: -46 } });

/** TomTom simulada: geocode devolve um centro; poiSearch devolve as empresas da cidade pedida. */
function fakeTomTom(byCity: Record<string, ReturnType<typeof poi>[]>) {
  const calls: string[] = [];
  const centers: Record<string, string> = {};
  const fetcher = async (url: string) => {
    const u = new URL(url);
    if (u.pathname.includes("/geocode/")) {
      const city = decodeURIComponent(u.pathname.split("/geocode/")[1]!.replace(".json", "")).split(",")[0]!;
      calls.push(`geo:${city}`);
      const lat = Object.keys(byCity).indexOf(city);
      centers[`${lat}`] = city;
      return Response.json({ results: [{ position: { lat, lon: 0 } }] });
    }
    const city = centers[u.searchParams.get("lat") ?? ""] ?? "?";
    calls.push(`poi:${city}:${u.searchParams.get("ofs")}`);
    const list = byCity[city] ?? [];
    return Response.json({ results: list, summary: { totalResults: list.length, numResults: list.length, offset: 0 } });
  };
  return { fetcher, calls };
}

async function tools() {
  const cursorKey = await deriveCursorKey("segredo-de-teste-sintetico");
  return { cursorKey, cursor: { signSearchCursor, SEARCH_CURSOR_TTL_MS } };
}

describe("áreas da pesquisa", () => {
  it("estado sem cidade percorre as cidades planejadas do estado, sem repetir e com teto", () => {
    const areas = planSearchAreas({ country: "BR", state: "SP" })!;
    expect(areas.slice(0, 3)).toEqual(["São Paulo", "Campinas", "Guarulhos"]);
    expect(areas.length).toBeLessThanOrEqual(MAX_SEARCH_AREAS);
    expect(new Set(areas).size).toBe(areas.length);
  });
  it("cidade informada ou só país: área única", () => {
    expect(planSearchAreas({ country: "BR", state: "SP", city: "Campinas" })).toBeNull();
    expect(planSearchAreas({ country: "BR" })).toBeNull();
  });
  it("respeita o país: região de outro país não gera cidades", () => {
    expect(planSearchAreas({ country: "PT", state: "SP" })).toBeNull();
    expect(planSearchAreas({ country: "IT", state: "Lombardia" })?.[0]).toBe("Milano");
  });
  it("localidades explícitas: até 10, sem duplicatas", () => {
    expect(planSearchAreas({ country: "BR", locations: ["Santos", "santos", "Sorocaba"] })).toEqual(["Santos", "Sorocaba"]);
    expect(planSearchAreas({ country: "BR", locations: Array.from({ length: 15 }, (_, i) => `C${i}`) })).toHaveLength(10);
  });
  it("descarta empresa de outro estado brasileiro", () => {
    expect(belongsToState("BR", "SP", "São Paulo")).toBe(true);
    expect(belongsToState("BR", "SP", "Minas Gerais")).toBe(false);
    expect(belongsToState("BR", "SP", null)).toBe(true);
  });
});

describe("pesquisa por estado progressiva (TomTom simulada)", () => {
  it("uma cidade por pedido, cursor avança de cidade, fim quando acabam as cidades", async () => {
    const { cursorKey, cursor } = await tools();
    const data = { country: "BR" as const, category: "barbearia", state: "SP", city: undefined };
    const areas = planSearchAreas(data)!.slice(0, 3);
    const byCity = Object.fromEntries(areas.map((c, i) => [c, [poi(`${i}a`, c), poi(`${i}b`, c, i === 0 ? "Minas Gerais" : "São Paulo")]]));
    const { fetcher, calls } = fakeTomTom(byCity);
    const q = await searchCriteriaHash(data);
    const admitted: number[] = [];
    const admit = async (n: number) => { admitted.push(n); };

    const first = await runTomTomSearch(data as never, "k", fetcher, 0, null, "user-a", q, cursorKey, cursor, admit, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.outcome.businesses.map((b) => b.id)).toEqual(["0a"]); // 0b era de MG
    expect(first.outcome.coverage?.outsideRadiusRemoved).toBe(1);
    expect(first.outcome.nextPageToken).toBeTruthy();
    const c1 = await verifySearchCursor(first.outcome.nextPageToken!, cursorKey, { userId: "user-a", queryHash: q });
    expect(c1.ok && c1.payload.a).toBe(1);
    // Cursor de outro usuário ou de outra pesquisa é recusado.
    expect((await verifySearchCursor(first.outcome.nextPageToken!, cursorKey, { userId: "user-b", queryHash: q })).ok).toBe(false);

    const second = await runTomTomSearch({ ...data, pageToken: "x" } as never, "k", fetcher, 0, null, "user-a", q, cursorKey, cursor, admit, 1);
    expect(second.ok && second.outcome.businesses.map((b) => b.id)).toEqual(["1a", "1b"]);
    expect(calls).toEqual([`geo:${areas[0]}`, `poi:${areas[0]}:0`, `geo:${areas[1]}`, `poi:${areas[1]}:0`]);
    expect(admitted).toEqual([2, 2]); // cada cidade nova: geocode + busca, reservados juntos na fila global

    const all = planSearchAreas(data)!;
    const last = await runTomTomSearch({ ...data, pageToken: "x" } as never, "k", fetcher, 0, null, "user-a", q, cursorKey, cursor, admit, all.length - 1);
    expect(last.ok && last.outcome.nextPageToken).toBeNull();
    const beyond = await runTomTomSearch({ ...data, pageToken: "x" } as never, "k", fetcher, 0, null, "user-a", q, cursorKey, cursor, admit, all.length);
    expect(beyond.ok).toBe(false);
  });
});
