import { describe, expect, it, vi } from "vitest";
import type { Business } from "@/types";

vi.mock("./repository", () => ({
  businessSearchRepository: { sourceName: "TomTom", search: vi.fn() },
}));

const { establishmentKeySet, findSavedDuplicate, hasEstablishment, norm } =
  await import("./establishment-identity");
const { dedupeKey } = await import("./store");
const { shouldAutoContinue, MAX_AUTO_FILL_PAGES } = await import("./continuation");

const base = (patch: Partial<Business>): Business => ({
  id: "",
  externalId: "",
  placeId: "",
  source: "TomTom",
  sourceUrl: null,
  mapsUrl: null,
  name: "Barbearia Centro",
  category: "Barbearia",
  street: null,
  houseNumber: null,
  neighborhood: null,
  city: "Londrina",
  state: "PR",
  postalCode: null,
  address: null,
  phone: null,
  website: null,
  socialUrl: null,
  instagram: null,
  country: "BR",
  email: null,
  openingHours: null,
  latitude: 0,
  longitude: 0,
  rating: null,
  reviews: null,
  photoRefs: [],
  photoAttributions: [],
  score: 0,
  scoreFactors: [],
  ...patch,
});

describe("normalização de identidade", () => {
  it("preserva dígitos e letras e remove só acentos e pontuação", () => {
    expect(norm("(43) 99999-1234")).toBe("43999991234");
    expect(norm("Café São João, Rua 10")).toBe("cafesaojoaorua10");
  });
});

describe("mesma empresa não é salva duas vezes", () => {
  it("bloqueia o mesmo ID da fonte", () => {
    const saved = [base({ id: "tt-1", placeId: "tt-1", address: "Rua A, 10" })];
    expect(
      findSavedDuplicate(saved, base({ id: "tt-1", placeId: "tt-1", address: "Rua A, 10" }))?.id,
    ).toBe("tt-1");
  });

  it("bloqueia a mesma empresa vinda com outro ID (outro provedor), pelo nome + endereço", () => {
    const saved = [
      base({
        id: "google-abc",
        placeId: "google-abc",
        address: "Rua Sergipe, 100 - Centro, Londrina - PR",
      }),
    ];
    const again = base({
      id: "tt-9",
      placeId: "tt-9",
      address: "Rua Sergipe 100, Centro, Londrina, PR",
    });
    expect(findSavedDuplicate(saved, again)?.id).toBe("google-abc");
  });

  it("detecta duplicado no conjunto em lote", () => {
    const keys = establishmentKeySet([base({ id: "tt-1", placeId: "tt-1", address: "Rua A, 10" })]);
    expect(hasEstablishment(keys, base({ id: "tt-1", placeId: "tt-1" }))).toBe(true);
  });
});

describe("filiais diferentes continuam separadas", () => {
  it("mesmo nome em endereços com números diferentes", () => {
    const saved = [base({ id: "tt-1", placeId: "tt-1", address: "Rua Sergipe, 10, Londrina" })];
    expect(
      findSavedDuplicate(
        saved,
        base({ id: "tt-2", placeId: "tt-2", address: "Rua Sergipe, 25, Londrina" }),
      ),
    ).toBeUndefined();
  });

  it("mesmo telefone central e mesmo site não unem filiais", () => {
    const saved = [
      base({
        id: "tt-1",
        placeId: "tt-1",
        address: "Av. Higienópolis, 500",
        phone: "(43) 3333-0000",
        website: "https://rede.com.br",
      }),
    ];
    const branch = base({
      id: "tt-2",
      placeId: "tt-2",
      address: "Av. Madre Leônia, 900",
      phone: "(43) 3333-0000",
      website: "https://rede.com.br",
    });
    expect(findSavedDuplicate(saved, branch)).toBeUndefined();
  });

  it("chave principal sem ID não colapsa endereços diferentes (regressão store.tsx:60)", () => {
    const a = dedupeKey(base({ address: "Barbearia Centro, Rua 10" }));
    const b = dedupeKey(base({ address: "Barbearia Centro, Rua 25" }));
    expect(a).not.toBe(b);
    expect(a).toContain("rua10");
  });
});

describe("continuação automática limitada", () => {
  it("só continua em página sem novidades e até o teto", () => {
    expect(shouldAutoContinue(0, "cursor", 0)).toBe(true);
    expect(shouldAutoContinue(3, "cursor", 0)).toBe(false);
    expect(shouldAutoContinue(0, null, 0)).toBe(false);
    expect(shouldAutoContinue(0, "cursor", MAX_AUTO_FILL_PAGES)).toBe(false);
  });
});
