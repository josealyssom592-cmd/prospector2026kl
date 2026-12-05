import { describe, expect, it } from "vitest";
import { buildLocalizedMessages, localLocaleFor, type LocalLocale } from "./local-templates";
import { langForCountry } from "./language";
import type { Business } from "@/types";

const business = (over: Partial<Business> = {}): Business =>
  ({ id: "x", name: "Casa Lumière", category: "restaurant", city: "Dublin", neighborhood: null, website: null, phone: "+353 1 000 0000", country: "IE", rating: null, reviews: null, score: 50, ...over }) as unknown as Business;

const LOCALES: LocalLocale[] = ["pt-PT", "en-IE", "fr-FR", "it-IT", "es-MX", "es-ES"];
const profile = { personalName: "Ana", companyName: "Estúdio Web" };

describe("abordagens locais sem tradução automática", () => {
  it("cada país usa a sua variante (MX e ES separados, Irlanda em inglês)", () => {
    expect(localLocaleFor(langForCountry("BR"), "BR")).toBeNull();
    expect(localLocaleFor(langForCountry("PT"), "PT")).toBe("pt-PT");
    expect(localLocaleFor(langForCountry("IE"), "IE")).toBe("en-IE");
    expect(localLocaleFor(langForCountry("FR"), "FR")).toBe("fr-FR");
    expect(localLocaleFor(langForCountry("IT"), "IT")).toBe("it-IT");
    expect(localLocaleFor(langForCountry("MX"), "MX")).toBe("es-MX");
    expect(localLocaleFor(langForCountry("ES"), "ES")).toBe("es-ES");
  });

  it.each(LOCALES)("%s: 5 estilos nas 2 etapas, com dados reais e sem marcadores soltos", (locale) => {
    const { first, second } = buildLocalizedMessages(locale, business(), profile);
    for (const texts of [first, second]) {
      expect(Object.keys(texts).sort()).toEqual(["comercial", "curiosidade", "curta", "direto", "natural"]);
      for (const text of Object.values(texts)) {
        expect(text.trim().length).toBeGreaterThan(20);
        expect(text).not.toMatch(/undefined|null|\{[a-z_]+\}|\$\{/);
      }
    }
    expect(second.natural).toContain("Casa Lumière");
    expect(second.comercial).toContain("Ana");
    expect(second.comercial).toContain("Ana — Estúdio Web");
  });

  it("sem perfil não inventa nome nem repete a apresentação", () => {
    for (const locale of LOCALES) {
      const { second } = buildLocalizedMessages(locale, business());
      expect(second.comercial).not.toMatch(/Alysson|Apex/);
      expect(second.comercial.trim().endsWith("?")).toBe(true);
    }
    expect(buildLocalizedMessages("en-IE", business()).second.comercial).toContain("thanks for getting back to me! I build websites for local businesses in Dublin");
  });

  it("variantes regionais do espanhol diferem", () => {
    const mx = buildLocalizedMessages("es-MX", business({ country: "MX" }));
    const es = buildLocalizedMessages("es-ES", business({ country: "ES" }));
    expect(mx.first.curta).toContain("¿No tienen sitio web?");
    expect(es.first.curta).toContain("¿No tenéis página web?");
    expect(mx.first.direto).toContain("menú");
    expect(es.first.direto).toContain("carta");
  });
});
