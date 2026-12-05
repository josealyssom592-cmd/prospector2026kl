import { describe, expect, it } from "vitest";
import { SEARCH_COUNTRIES, localCityName, countryConfig, countryFlag, countryName, isSearchCountry, tomTomLanguage } from "./countries";
import { fullAddress, normalizePhone } from "@/features/prospector/format";
import type { Business } from "@/types";

describe("destinos de prospecção", () => {
  it("permite somente os 7 países definidos, com Brasil primeiro", () => {
    expect([...SEARCH_COUNTRIES]).toEqual(["BR", "PT", "IE", "FR", "IT", "MX", "ES"]);
    expect(isSearchCountry("IE")).toBe(true);
    expect(isSearchCountry("US")).toBe(false);
    expect(isSearchCountry("DE")).toBe(false);
  });

  it("nomeia os destinos em português", () => {
    expect(SEARCH_COUNTRIES.map(countryName)).toEqual(["Brasil", "Portugal", "Irlanda", "França", "Itália", "México", "Espanha"]);
    expect(countryFlag("IE")).toBe("🇮🇪");
    expect(countryConfig("MX").callingCode).toBe("52");
    expect(countryConfig("IE").callingCode).toBe("353");
  });

  it("escolhe o idioma TomTom pelo destino", () => {
    expect(SEARCH_COUNTRIES.map(tomTomLanguage)).toEqual(["pt-BR", "pt-PT", "en-GB", "fr-FR", "it-IT", "es-419", "es-ES"]);
  });

  it("mostra o país no endereço de leads internacionais e normaliza telefone com DDI", () => {
    const b = { address: "Rua Augusta 1", neighborhood: null, city: "Lisboa", state: null, postalCode: "1100-053", country: "PT" } as unknown as Business;
    expect(fullAddress(b)).toContain("Portugal");
    expect(fullAddress({ ...b, country: "BR" })).not.toContain("Brasil");
    expect(normalizePhone("01 234 5678", "IE")).toBe("35312345678");
    expect(normalizePhone("+52 55 1234 5678", "MX")).toBe("525512345678");
  });

  it("converte nomes em português de cidades para o nome local da TomTom", () => {
    expect(localCityName("MX", "Cidade do México")).toBe("Ciudad de México");
    expect(localCityName("IT", "Milão")).toBe("Milano");
    expect(localCityName("MX", "Guadalajara")).toBe("Guadalajara");
    expect(localCityName("BR", "Campinas")).toBe("Campinas");
  });
});

describe("endereço sem repetição", () => {
  it("não repete cidade, bairro e CEP que já estão no endereço da fonte", () => {
    const b = { address: "Rua Quinze de Novembro, 430, 17230-043, Itapuí", neighborhood: "Itapuí", city: "Itapuí", state: "São Paulo", postalCode: "17230", country: "BR" } as never;
    expect(fullAddress(b)).toBe("Rua Quinze de Novembro, 430, 17230-043, Itapuí · São Paulo");
  });
  it("mantém as partes ausentes do endereço", () => {
    const b = { address: "Rua A, 1", neighborhood: "Centro", city: "Campinas", state: "SP", postalCode: "13010-000", country: "BR" } as never;
    expect(fullAddress(b)).toBe("Rua A, 1 · Centro · Campinas - SP · 13010-000");
  });
});

describe("endereço: siglas curtas", () => {
  it("não confunde a sigla do estado com parte de uma palavra", () => {
    const b = { address: "Rua Spinoza, 10", neighborhood: null, city: "Campinas", state: "SP", postalCode: null, country: "BR" } as never;
    expect(fullAddress(b)).toBe("Rua Spinoza, 10 · Campinas - SP");
  });
});
