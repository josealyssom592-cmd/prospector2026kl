import { describe, expect, it } from "vitest";
import { scoreBusiness, scoreExplanation } from "./scoring";
import type { Business } from "@/types";

const base = { id: "s1", name: "Empresa Sintética", category: "padaria", city: null, state: null, street: null, neighborhood: null, postalCode: null, website: null, phone: null, country: "BR", rating: null, reviews: null, instagram: null, openingHours: null, photoRefs: [] } as unknown as Omit<Business, "score" | "scoreFactors">;

describe("score de oportunidade", () => {
  it("é determinístico e só usa dados presentes", () => {
    const a = scoreBusiness(base), b = scoreBusiness({ ...base });
    expect(a).toEqual(b);
    expect(a.factors.map((f) => f.label)).toEqual(["Site não informado na fonte"]);
    expect(a.factors.some((f) => /WhatsApp|Telefone|Instagram|avalia|Nota/.test(f.label))).toBe(false);
  });
  it("soma sinais reais e fica entre 0 e 100", () => {
    const full = scoreBusiness({ ...base, category: "barbearia", phone: "+55 19 99999-0000", city: "Campinas", state: "SP", street: "Rua X", rating: 4.8, reviews: 200, instagram: "x", openingHours: "x", postalCode: "1", neighborhood: "c" } as never);
    expect(full.score).toBeLessThanOrEqual(100);
    expect(full.score).toBeGreaterThanOrEqual(80);
    expect(scoreBusiness({ ...base, website: "https://x.test" } as never).score).toBe(0);
  });
  it("explica nível e critérios sem prometer conversão", () => {
    const s = scoreBusiness(base);
    const e = scoreExplanation({ score: s.score, scoreFactors: s.factors, website: null, phone: null });
    expect(e.level).toBe("baixa");
    expect(e.missing).toContain("sem telefone na fonte");
    expect(JSON.stringify(e)).not.toMatch(/probabilidade|garant/i);
  });
});
