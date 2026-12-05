import { describe, expect, it } from "vitest";
import { buildMessages, buildSecondMessages, messageSender } from "./generators";
import { buildLocalizedMessages } from "./local-templates";
import { parsePersisted } from "./persisted";
import { prefsFromRow, prefsRow } from "@/features/cloud/rows";
import { emptyCloudData } from "@/features/cloud/model";
import type { Business } from "@/types";

const business = { id: "x", name: "Barbearia Exemplo", category: "barbearia", city: "Campinas", neighborhood: null, website: null, phone: "+55 19 99999-0000", country: "BR", rating: null, reviews: null, score: 50 } as unknown as Business;
const all = (p?: Parameters<typeof buildMessages>[1]) => [
  ...Object.values(buildMessages(business, p)),
  ...Object.values(buildSecondMessages(business, p)),
  ...Object.values(buildLocalizedMessages("pt-PT", { ...business, country: "PT" } as Business, p).first),
].join("\n");

describe("nome da minha empresa (opcional)", () => {
  it("conta nova começa vazia e sem nome padrão", () => {
    const fresh = parsePersisted(null).profile;
    expect(fresh).toEqual({ personalName: "", companyName: "" });
    expect(emptyCloudData().profile.companyName).toBe("");
  });

  it("vazio: mensagens naturais, sem linha de empresa nem marcadores", () => {
    const text = all(messageSender({ personalName: "", companyName: "" }));
    expect(text).not.toMatch(/undefined|null|\{|\}|Apex|Peixoto|Alysson/);
    expect(text).not.toMatch(/ da \.|, da$|— $/m);
  });

  it("preenchido mas desligado: não aparece", () => {
    const text = all(messageSender({ personalName: "Ana", companyName: "Estúdio Web", includeCompany: false }));
    expect(text).not.toContain("Estúdio Web");
    expect(text).toContain("Ana");
  });

  it("preenchido e ligado pelo usuário: aparece", () => {
    expect(all(messageSender({ personalName: "Ana", companyName: "Estúdio Web", includeCompany: true }))).toContain("Estúdio Web");
  });

  it("a preferência é salva no perfil da conta (nuvem) e volta igual", () => {
    const data = { ...emptyCloudData(), profile: { personalName: "Ana", companyName: "Estúdio Web", includeCompany: true } };
    const row = prefsRow("u1", data);
    expect(prefsFromRow(row as unknown as Record<string, unknown>).profile).toEqual(data.profile);
    const off = prefsRow("u1", { ...data, profile: { personalName: "Ana", companyName: "Estúdio Web" } });
    expect(off.profile).toEqual({ personalName: "Ana", companyName: "Estúdio Web" });
  });
});
