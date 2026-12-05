/**
 * Modo demonstração da busca: empresas FICTÍCIAS, geradas localmente, sem chamar o TomTom.
 *
 * Só existe em desenvolvimento (`import.meta.env.DEV`) e com `VITE_SEARCH_DEMO=true`;
 * um build de produção nunca o ativa. Cada empresa é marcada como demonstração no nome,
 * na fonte e no ID, não tem telefone (para nenhum WhatsApp real ser aberto) e o site,
 * quando existe, usa o domínio reservado `.invalid`.
 */
import type { Business, SearchCriteria, SearchOutcome } from "@/types";
import { scoreBusiness } from "./scoring";

export const DEMO_SOURCE = "Demonstração";
export const DEMO_PREFIX = "[DEMO]";
const PAGE_SIZE = 8;
const PAGES = 3;
const SUFFIXES = [
  "Central",
  "do Bairro",
  "Express",
  "Prime",
  "Popular",
  "Avenida",
  "Nova Era",
  "Santa Luzia",
];
const STREETS = [
  "Rua das Acácias",
  "Avenida Brasil",
  "Rua XV de Novembro",
  "Rua das Palmeiras",
  "Travessa do Comércio",
];

export function isDemoSearchEnabled(
  env: { DEV?: boolean; VITE_SEARCH_DEMO?: string } = import.meta.env,
): boolean {
  return env.DEV === true && env.VITE_SEARCH_DEMO === "true";
}

export function isDemoBusiness(business: Pick<Business, "source">): boolean {
  return business.source === DEMO_SOURCE;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function title(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : "Empresa";
}

/** Gera a página pedida; mesma busca = mesmas empresas (IDs estáveis, sem duplicar entre páginas). */
export function buildDemoOutcome(criteria: SearchCriteria): SearchOutcome {
  const city = title(criteria.locations?.find(Boolean) || criteria.city || "Cidade");
  const state = (criteria.state || "").toUpperCase();
  const label = title(criteria.term || criteria.category);
  const seed = hash(`${label}|${city}|${state}`);
  const page = Math.max(0, Number(criteria.pageToken?.replace("demo:", "")) || 0);
  const businesses: Business[] = [];
  for (let i = 0; i < PAGE_SIZE; i++) {
    const n = page * PAGE_SIZE + i;
    const r = hash(`${seed}:${n}`);
    const id = `demo-${seed.toString(36)}-${n}`;
    const street = STREETS[r % STREETS.length]!;
    const number = String(10 + (r % 990));
    const hasSite = r % 3 === 0;
    const rated = r % 4 !== 0;
    const base: Omit<Business, "score" | "scoreFactors"> = {
      id,
      externalId: id,
      placeId: id,
      source: DEMO_SOURCE,
      sourceUrl: null,
      mapsUrl: null,
      name: `${DEMO_PREFIX} ${label} ${SUFFIXES[(r >>> 3) % SUFFIXES.length]} ${n + 1}`,
      category: label,
      street,
      houseNumber: number,
      neighborhood: "Centro",
      city,
      state: state || null,
      postalCode: null,
      address: `${street}, ${number} - Centro, ${city}${state ? ` - ${state}` : ""}`,
      phone: null,
      website: hasSite ? `https://${id}.invalid` : null,
      instagram: null,
      country: "BR",
      openingHours: r % 2 === 0 ? "Seg–Sex 08:00–18:00" : null,
      latitude: -15.79 + ((r % 1000) - 500) / 10000,
      longitude: -47.88 + (((r >>> 10) % 1000) - 500) / 10000,
      rating: rated ? 3.5 + ((r >>> 5) % 16) / 10 : null,
      reviews: rated ? 5 + ((r >>> 7) % 300) : null,
      photoRefs: [],
      photoAttributions: [],
      description: "Empresa fictícia do modo demonstração. Não existe e não deve ser contatada.",
    };
    const { score, factors } = scoreBusiness(base);
    businesses.push({ ...base, score, scoreFactors: factors });
  }
  const next = page + 1 < PAGES ? `demo:${page + 1}` : null;
  return {
    businesses,
    total: PAGE_SIZE * PAGES,
    truncated: next !== null,
    cached: false,
    areaLabel: `${city}${state ? ` - ${state}` : ""} (demonstração)`,
    nextPageToken: next,
    coverage: {
      queries: 0,
      requests: 0,
      rawResults: businesses.length,
      duplicatesRemoved: 0,
      notes: [
        "Modo demonstração: empresas fictícias geradas localmente; nenhuma consulta ao TomTom.",
      ],
    },
  };
}

export async function demoSearch(criteria: SearchCriteria) {
  await new Promise((resolve) => setTimeout(resolve, 350));
  return { ok: true as const, outcome: buildDemoOutcome(criteria) };
}
