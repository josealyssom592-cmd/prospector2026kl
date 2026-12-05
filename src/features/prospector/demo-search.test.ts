import { describe, expect, it } from "vitest";
import { buildDemoOutcome, DEMO_PREFIX, DEMO_SOURCE, isDemoSearchEnabled } from "./demo-search";
import { mergeResultPage } from "./establishment-identity";

const criteria = { category: "barbearia", city: "Campinas", state: "sp" };

describe("busca de demonstração", () => {
  it("só liga em desenvolvimento com a variável explícita", () => {
    expect(isDemoSearchEnabled({ DEV: true, VITE_SEARCH_DEMO: "true" })).toBe(true);
    expect(isDemoSearchEnabled({ DEV: false, VITE_SEARCH_DEMO: "true" })).toBe(false);
    expect(isDemoSearchEnabled({ DEV: true })).toBe(false);
    expect(isDemoSearchEnabled({ DEV: true, VITE_SEARCH_DEMO: "1" })).toBe(false);
  });

  it("toda empresa é identificada como fictícia e não tem telefone nem site real", () => {
    const { businesses } = buildDemoOutcome(criteria);
    expect(businesses.length).toBeGreaterThan(0);
    for (const b of businesses) {
      expect(b.source).toBe(DEMO_SOURCE);
      expect(b.name.startsWith(DEMO_PREFIX)).toBe(true);
      expect(b.id.startsWith("demo-")).toBe(true);
      expect(b.phone).toBeNull();
      if (b.website) expect(new URL(b.website).hostname.endsWith(".invalid")).toBe(true);
      expect(b.city).toBe("Campinas");
      expect(b.state).toBe("SP");
    }
  });

  it("é estável e pagina sem repetir empresas até acabar", () => {
    const first = buildDemoOutcome(criteria);
    expect(buildDemoOutcome(criteria).businesses.map((b) => b.id)).toEqual(
      first.businesses.map((b) => b.id),
    );
    let all = first.businesses;
    let token = first.nextPageToken;
    let pages = 1;
    while (token) {
      const page = buildDemoOutcome({ ...criteria, pageToken: token });
      const merged = mergeResultPage(all, page.businesses);
      expect(merged.duplicates).toBe(0);
      all = merged.results;
      token = page.nextPageToken;
      pages++;
    }
    expect(pages).toBe(3);
    expect(all).toHaveLength(first.total);
  });
});
