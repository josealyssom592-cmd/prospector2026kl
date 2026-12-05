import { describe, expect, it } from "vitest";
import { fingerprints, phoneKey } from "./contacted";
import { isEstablishmentContacted } from "./establishment-identity";

const base = { id: "tt-1", name: "Pomet Milano", address: "Via Valpetrosa 1, 20123 Milano", phone: "02 7210 5356", website: "https://rede.example.com", country: "IT" };

describe("empresas abordadas por conta", () => {
  it("usa telefone completo com DDI e nunca o domínio", () => {
    expect(phoneKey("02 7210 5356", "IT")).toBe("tel:+390272105356");
    const keys = fingerprints(base);
    expect(keys).toContain("tel:+390272105356");
    expect(keys.some((k) => k.startsWith("site:"))).toBe(false);
  });
  it("reconhece por ID, nome+endereço ou telefone; mesmo domínio em outra filial não bloqueia", () => {
    const marks = new Set(fingerprints(base));
    expect(isEstablishmentContacted({ ...base, id: "outro-id" }, marks)).toBe(true);
    expect(isEstablishmentContacted({ ...base, id: "x", name: "Outro", address: "Outra rua" }, marks)).toBe(true);
    const filial = { id: "tt-2", name: "Pomet Milano", address: "Corso Como 5, Milano", phone: "02 1111 2222", website: base.website, country: "IT" };
    expect(isEstablishmentContacted(filial, marks)).toBe(false);
    expect(isEstablishmentContacted(filial, new Set(["site:rede.example.com"]))).toBe(false);
  });
});
