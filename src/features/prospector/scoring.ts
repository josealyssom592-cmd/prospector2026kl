import type { Business, ScoreFactor } from "@/types";
import { normalizePhone } from "./format";

/** Categorias com maior aderência a venda de site institucional. */
const RELEVANT = [
  "barbearia",
  "cabelereiro",
  "cabeleireiro",
  "salão",
  "salao",
  "clínica",
  "clinica",
  "dentista",
  "odonto",
  "restaurante",
  "pizzaria",
  "lanchonete",
  "academia",
  "estética",
  "estetica",
  "pet",
  "veterinár",
  "advocacia",
  "advogado",
  "oficina",
  "auto",
  "imobiliár",
  "arquitet",
  "contabil",
  "hotel",
  "pousada",
  "loja",
  // Termos equivalentes nos países atendidos (en/fr/it/es), pois a fonte devolve a categoria no idioma local.
  "barber",
  "hair",
  "salon",
  "beauty",
  "coiff",
  "parrucch",
  "peluquer",
  "clinic",
  "clínic",
  "clinique",
  "dentist",
  "dentaire",
  "dental",
  "dentale",
  "restaur",
  "ristor",
  "trattor",
  "pizz",
  "gym",
  "fitness",
  "palestra",
  "gimnas",
  "veterin",
  "lawyer",
  "avocat",
  "avvocat",
  "abogad",
  "garage",
  "officina",
  "taller",
  "real estate",
  "immobili",
  "inmobili",
  "architect",
  "archit",
  "arquitect",
  "account",
  "comptab",
  "commercialist",
  "contab",
  "hôtel",
  "albergo",
  "hostal",
  "shop",
  "boutique",
  "negozio",
  "tienda",
];

export function isRelevantCategory(category: string) {
  const c = category.toLowerCase();
  return RELEVANT.some((k) => c.includes(k));
}

/**
 * Lead Score 0–100 calculado somente com dados realmente retornados pela fonte de busca.
 * Nada é inferido nem inventado.
 */
export function scoreBusiness(
  business: Omit<Business, "score" | "scoreFactors">,
): { score: number; factors: ScoreFactor[] } {
  const factors: ScoreFactor[] = [];

  if (!business.website) factors.push({ label: "Site não informado na fonte", points: 30 });
  if (business.phone) factors.push({ label: "Telefone disponível", points: 15 });
  if (normalizePhone(business.phone, business.country)) factors.push({ label: "WhatsApp provável", points: 10 });
  if (business.rating !== null && business.rating > 4.5)
    factors.push({ label: `Nota ${business.rating.toFixed(1)} na fonte`, points: 10 });
  if (business.reviews !== null && business.reviews > 100)
    factors.push({ label: `${business.reviews} avaliações`, points: 10 });
  if (business.instagram) factors.push({ label: "Instagram identificado", points: 5 });
  if (business.city && business.state && business.street)
    factors.push({ label: "Localização completa", points: 5 });
  if (isRelevantCategory(business.category))
    factors.push({ label: "Categoria relevante para venda de site", points: 10 });

  const extra: string[] = [];
  if (business.openingHours) extra.push("horário de funcionamento");
  if (business.photoRefs.length > 0) extra.push("fotos no perfil");
  if (business.postalCode) extra.push("CEP");
  if (business.neighborhood) extra.push("bairro");
  if (extra.length > 0)
    factors.push({ label: `Outros sinais: ${extra.join(", ")}`, points: Math.min(5, extra.length) });

  const score = Math.min(
    100,
    factors.reduce((sum, f) => sum + f.points, 0),
  );
  return { score, factors };
}

export type Priority = "quente" | "media" | "baixa";

/** Explicação do score: nível (alta/média/baixa), frase curta e os sinais reais que somaram e faltaram. */
export function scoreExplanation(business: Pick<Business, "score" | "scoreFactors" | "website" | "phone">) {
  const level = business.score >= 80 ? "alta" : business.score >= 60 ? "média" : "baixa";
  const factors = Array.isArray(business.scoreFactors) ? [...business.scoreFactors].sort((a, b) => b.points - a.points) : [];
  const top = factors.slice(0, 2).map((f) => f.label.toLocaleLowerCase("pt-BR"));
  const missing: string[] = [];
  if (business.website) missing.push("já tem site informado (menos urgência)");
  if (!business.phone) missing.push("sem telefone na fonte");
  const basic = top.length ? `Oportunidade ${level}: ${top.join(" e ")}.` : `Oportunidade ${level}: poucos sinais disponíveis na fonte.`;
  return { level, basic, factors, missing };
}

export function priorityFor(score: number): {
  key: Priority;
  label: string;
  emoji: string;
} {
  if (score >= 80) return { key: "quente", label: "Oportunidade quente", emoji: "🔥" };
  if (score >= 60) return { key: "media", label: "Oportunidade média", emoji: "🟡" };
  return { key: "baixa", label: "Baixa prioridade", emoji: "⚪" };
}

/** Frase objetiva com os sinais reais que tornam a empresa uma oportunidade. */
export function opportunityHeadline(business: Business) {
  const signals: string[] = [];
  if (!business.website) signals.push("sem site informado");
  else signals.push("site encontrado");
  if (business.phone) signals.push("telefone");
  if (normalizePhone(business.phone, business.country)) signals.push("WhatsApp provável");
  if (business.rating !== null && business.rating >= 4.5) signals.push("boa reputação");
  if (business.reviews !== null && business.reviews > 100) signals.push("muitas avaliações");
  return signals.join(" + ");
}

export function mainOpportunity(business: Business) {
  if (!business.website && normalizePhone(business.phone, business.country))
    return "Criar site e abordar direto pelo WhatsApp";
  if (!business.website) return "Criar a primeira presença online da empresa";
  if (business.rating !== null && business.rating >= 4.5)
    return "Transformar a boa reputação em um site mais profissional";
  return "Melhorar a apresentação digital existente";
}
