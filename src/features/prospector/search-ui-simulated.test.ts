/**
 * Paginação, deduplicação e mapa com dados SIMULADOS (somente neste teste).
 * Nenhum serviço pago é chamado: o repositório de busca é substituído por um mock.
 */
import { describe, expect, it, vi } from "vitest";
import type { Business } from "@/types";

vi.mock("./repository", () => ({
  businessSearchRepository: { sourceName: "TomTom", search: vi.fn() },
}));

const { mergeResultPage } = await import("./establishment-identity");
const { shouldAutoContinue, MAX_AUTO_FILL_PAGES } = await import("./continuation");
const { MAP_KEY_MISSING_MESSAGE, mapUnavailableReason } = await import("./map-config");

const fake = (id: string, name: string, address: string): Business => ({
  id,
  externalId: id,
  placeId: id,
  source: "TomTom",
  sourceUrl: null,
  mapsUrl: null,
  name,
  category: "Barbearia",
  street: null,
  houseNumber: null,
  neighborhood: null,
  city: "Londrina",
  state: "PR",
  postalCode: null,
  address,
  phone: null,
  website: null,
  socialUrl: null,
  instagram: null,
  country: "BR",
  email: null,
  openingHours: null,
  latitude: -23.3,
  longitude: -51.16,
  rating: null,
  reviews: null,
  photoRefs: [],
  photoAttributions: [],
  score: 0,
  scoreFactors: [],
});

const page1 = [
  fake("t1", "Barbearia Centro", "Rua Sergipe, 100"),
  fake("t2", "Barbearia Centro", "Av. Higienópolis, 900"),
  fake("t3", "Corte Fino", "Rua Pará, 12"),
];
// Página 2 repete t3 (mesmo ID) e devolve a filial da Rua Sergipe com outro ID.
const page2 = [
  fake("t3", "Corte Fino", "Rua Pará, 12"),
  fake("t9", "Barbearia Centro", "Rua Sergipe, 100"),
  fake("t4", "Studio Navalha", "Rua Goiás, 45"),
];

describe("carregar mais resultados (simulado)", () => {
  it("a primeira página entra inteira", () => {
    const first = mergeResultPage([], page1);
    expect(first.results.map((b) => b.id)).toEqual(["t1", "t2", "t3"]);
    expect(first.duplicates).toBe(0);
  });
  it("a segunda página acrescenta só empresas novas, sem duplicados", () => {
    const first = mergeResultPage([], page1).results;
    const second = mergeResultPage(first, page2);
    expect(second.results.map((b) => b.id)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(second.added).toBe(1);
    expect(second.duplicates).toBe(2);
  });
  it("filiais da mesma rede em endereços diferentes continuam separadas", () => {
    const merged = mergeResultPage([], page1).results.filter((b) => b.name === "Barbearia Centro");
    expect(merged).toHaveLength(2);
  });
  it("página repetida não altera a lista", () => {
    const first = mergeResultPage([], page1).results;
    expect(mergeResultPage(first, page1).results).toEqual(first);
  });
  it("continuação automática para quando há token e a página veio vazia, até o limite", () => {
    expect(shouldAutoContinue(0, "cursor", 0)).toBe(true);
    expect(shouldAutoContinue(3, "cursor", 0)).toBe(false);
    expect(shouldAutoContinue(0, null, 0)).toBe(false);
    expect(shouldAutoContinue(0, "cursor", MAX_AUTO_FILL_PAGES)).toBe(false);
  });
});

describe("mapa sem chave pública", () => {
  it("mostra a mensagem de mapa desativado", () => {
    expect(MAP_KEY_MISSING_MESSAGE).toBe("Mapa desativado: chave pública do mapa não configurada.");
    expect(mapUnavailableReason(undefined)).toBe(MAP_KEY_MISSING_MESSAGE);
    expect(mapUnavailableReason("   ")).toBe(MAP_KEY_MISSING_MESSAGE);
    expect(mapUnavailableReason("chave-publica")).toBeNull();
  });
});
