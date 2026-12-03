import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { scoreBusiness } from "@/features/prospector/scoring";
import { classifyWebsite } from "@/features/prospector/website";
import type { Business, SearchOutcome } from "@/types";

const inputSchema = z.object({ country: z.string().trim().length(2).optional(), category: z.string().trim().min(1).max(100), city: z.string().trim().max(120).optional(), state: z.string().trim().max(120).optional(), term: z.string().trim().max(120).optional(), limit: z.number().int().min(5).max(100).optional(), pageToken: z.string().min(1).max(2048).optional() });
type Result = { ok: true; outcome: SearchOutcome } | { ok: false; code: "config" | "permissao" | "rate-limit" | "timeout" | "rede" | "vazio" | "local" | "limite" | "cursor"; message: string; detail?: string };

/** Teto documentado de offset da Search API (ofs); acima disso a TomTom recusa a consulta. */
export const TOMTOM_MAX_OFFSET = 1900;

type SearchInput = z.infer<typeof inputSchema>;
type TomTomItem = { id?: string; poi?: { name?: string; phone?: string; url?: string; categories?: string[] }; address?: { freeformAddress?: string; streetName?: string; streetNumber?: string; municipality?: string; countryCode?: string; country?: string; postalCode?: string; municipalitySubdivision?: string; countrySubdivision?: string }; position?: { lat?: number; lon?: number }; score?: number };
type TomTomError = { detailedError?: { code?: string; message?: string }; error?: { code?: string; message?: string }; message?: string };

const TOMTOM_POI_SEARCH_ENDPOINT = "https://api.tomtom.com/search/2/poiSearch";

function tomTomErrorDetail(status: number, body: string) {
  let message = body.trim();
  try {
    const payload = JSON.parse(body) as TomTomError;
    message = payload.detailedError?.message ?? payload.error?.message ?? payload.message ?? message;
  } catch {
    // A API pode devolver texto simples em respostas de proxy; registre somente um trecho seguro.
  }
  return `HTTP ${status}: ${message.slice(0, 500) || "sem mensagem retornada"}`;
}

function logTomTomFailure(operation: "search" | "details", status: number, detail: string) {
  // Nunca inclua a URL: ela contém a chave como parâmetro de consulta.
  console.error("[TOMTOM]", { operation, status, detail });
}

export function buildTomTomSearchUrl(data: SearchInput & { offset?: number }, key: string): string {
  const query = [data.term || data.category, data.city, data.state].filter(Boolean).join(" ");
  const params = new URLSearchParams({ key, limit: String(data.limit ?? 100), ofs: String(data.offset ?? 0), language: "en-US" });
  if (data.country) params.set("countrySet", data.country.toUpperCase());
  return `${TOMTOM_POI_SEARCH_ENDPOINT}/${encodeURIComponent(query)}.json?${params}`;
}

/** Calcula a próxima página somente a partir dos metadados oficiais da Search API v2. */
export function getTomTomPageProgress(summary: { totalResults?: number; numResults?: number; offset?: number } | undefined, requestedOffset: number, receivedCount: number) {
  const offset = summary?.offset ?? requestedOffset;
  const numResults = summary?.numResults ?? receivedCount;
  const totalResults = summary?.totalResults ?? offset + numResults;
  const nextOffset = offset + numResults;
  return { offset, numResults, totalResults, nextOffset, hasMore: numResults > 0 && nextOffset < totalResults && nextOffset <= TOMTOM_MAX_OFFSET };
}

/** Resolve a área pesquisada no servidor para ancorar a busca de POIs no local correto. */
async function geocodeTomTomLocation(data: SearchInput, key: string) {
  const location = [data.city, data.state, data.country].filter(Boolean).join(", ");
  if (!location) return null;
  const params = new URLSearchParams({ key, limit: "1", language: "en-US" });
  if (data.country) params.set("countrySet", data.country.toUpperCase());
  try {
    const response = await fetch(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(location)}.json?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const payload = await response.json() as { results?: Array<{ position?: { lat?: number; lon?: number } }> };
    const position = payload.results?.[0]?.position;
    return typeof position?.lat === "number" && typeof position.lon === "number" ? { lat: position.lat, lon: position.lon } : null;
  } catch {
    // A consulta de POIs ainda pode localizar o texto diretamente; não bloqueie a busca.
    return null;
  }
}

export const getTomTomPlaceDetails = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data: unknown) => z.object({ placeId: z.string().trim().min(1).max(300) }).parse(data)).handler(async ({ data, context }) => {
  const key = process.env["TOMTOM_API_KEY"]?.trim();
  if (!key) return { ok: false as const, code: "config" as const, message: "A busca global ainda não está configurada." };
  try {
    const { enforceOperationLimit } = await import("./operation-limit.server");
    await enforceOperationLimit("details", context.userId);
  } catch (error) {
    return { ok: false as const, code: "rate-limit" as const, message: error instanceof Error ? error.message : "Limite de consultas atingido." };
  }
  try {
    const response = await fetch(`https://api.tomtom.com/search/2/poiDetails/${encodeURIComponent(data.placeId)}.json?key=${encodeURIComponent(key)}&language=en-US`, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) {
      const detail = tomTomErrorDetail(response.status, await response.text());
      logTomTomFailure("details", response.status, detail);
      return { ok: false as const, code: response.status === 401 ? "config" as const : response.status === 403 ? "permissao" as const : response.status === 429 ? "rate-limit" as const : "rede" as const, message: "Não foi possível consultar os detalhes no TomTom.", detail };
    }
    const item = await response.json() as { poi?: { name?: string; phone?: string; url?: string; categories?: string[] }; address?: { freeformAddress?: string }; dataSources?: { geometry?: { id?: string } } };
    const website = classifyWebsite(item.poi?.url);
    return { ok: true as const, details: { openingHours: null, phone: item.poi?.phone ?? null, website: website.website, category: item.poi?.categories?.[0] ?? null, address: item.address?.freeformAddress ?? null, mapsUrl: null, rating: null, reviews: null, description: null, publicReviews: [], photoRefs: [], photoAttributions: [] } };
  } catch (error) { return { ok: false as const, code: "rede" as const, message: "Não foi possível consultar os detalhes no TomTom.", detail: error instanceof Error ? error.message : String(error) }; }
});

export const searchTomTomBusinesses = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data: unknown) => inputSchema.parse(data)).handler(async ({ data, context }): Promise<Result> => {
  const key = process.env["TOMTOM_API_KEY"]?.trim();
  if (!key) return { ok: false, code: "config", message: "A busca global ainda não está configurada.", detail: "TOMTOM_API_KEY ausente no ambiente do servidor." };
  const cursorSecret = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!cursorSecret) return { ok: false, code: "config", message: "A busca ainda não está configurada.", detail: "Segredo do servidor ausente para assinar a continuação." };
  const { deriveCursorKey, searchCriteriaHash, signSearchCursor, verifySearchCursor, SEARCH_CURSOR_TTL_MS } = await import("./search-cursor.server");
  const cursorKey = await deriveCursorKey(cursorSecret);
  const queryHash = await searchCriteriaHash(data);
  // Continuação da mesma pesquisa: cursor assinado pelo servidor, sem consumir nova unidade.
  let offset = 0;
  let position: { lat: number; lon: number } | null = null;
  if (data.pageToken) {
    const check = await verifySearchCursor(data.pageToken, cursorKey, { userId: context.userId, queryHash });
    if (!check.ok) return { ok: false, code: "cursor", message: "Esta continuação expirou ou não pertence a esta pesquisa. Faça a pesquisa novamente.", detail: `cursor:${check.reason}` };
    offset = check.payload.o;
    if (typeof check.payload.lat === "number" && typeof check.payload.lon === "number") position = { lat: check.payload.lat, lon: check.payload.lon };
  }
  try {
    const { enforceOperationLimit } = await import("./operation-limit.server");
    // Nova pesquisa = exatamente 1 unidade em "search". Páginas seguintes usam a janela
    // separada "details" apenas como proteção antiabuso, sem contar como pesquisa.
    await enforceOperationLimit(data.pageToken ? "details" : "search", context.userId);
  } catch (error) {
    return { ok: false, code: "limite", message: error instanceof Error ? error.message : "Limite de pesquisas atingido. Aguarde e tente novamente." };
  }
  try {
    const searchUrl = new URL(buildTomTomSearchUrl({ ...data, offset }, key));
    // A geocodificação acontece só na primeira página; a continuação reutiliza o centro do cursor.
    if (!data.pageToken) position = await geocodeTomTomLocation(data, key);
    if (position) {
      searchUrl.searchParams.set("lat", String(position.lat));
      searchUrl.searchParams.set("lon", String(position.lon));
    }
    const response = await fetch(searchUrl, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) {
      const detail = tomTomErrorDetail(response.status, await response.text());
      logTomTomFailure("search", response.status, detail);
      if (response.status === 400) return { ok: false, code: "local", message: "O TomTom não aceitou os dados da busca. Revise o termo e a localização.", detail };
      if (response.status === 401) return { ok: false, code: "config", message: "A chave do TomTom está ausente ou é inválida.", detail };
      if (response.status === 403) return { ok: false, code: "permissao", message: "A chave do TomTom não tem acesso à API Search.", detail };
      if (response.status === 429) return { ok: false, code: "rate-limit", message: "Limite de consultas do TomTom atingido. Aguarde e tente novamente.", detail };
      return { ok: false, code: "rede", message: response.status >= 500 ? "O TomTom está indisponível no momento. Tente novamente." : "O TomTom não concluiu a consulta.", detail };
    }
    const payload = await response.json() as { results?: TomTomItem[]; summary?: { totalResults?: number; numResults?: number; offset?: number } };
    const query = [data.term || data.category, data.city, data.state].filter(Boolean).join(" ");
    let validationDiscarded = 0;
    const rawResults = payload.results ?? [];
    const businesses: Business[] = rawResults.flatMap((item): Business[] => {
      const p = item.position, poi = item.poi, address = item.address;
      if (!item.id || !poi?.name || !p || typeof p.lat !== "number" || typeof p.lon !== "number") { validationDiscarded += 1; return []; }
      const base = { id: item.id, externalId: item.id, placeId: item.id, source: "TomTom", sourceUrl: null, mapsUrl: null, name: poi.name, category: poi.categories?.[0] ?? data.category, street: address?.streetName ?? null, houseNumber: address?.streetNumber ?? null, neighborhood: address?.municipalitySubdivision ?? null, city: address?.municipality ?? null, state: address?.countrySubdivision ?? null, postalCode: address?.postalCode ?? null, address: address?.freeformAddress ?? null, phone: poi.phone ?? null, website: classifyWebsite(poi.url).website, socialUrl: classifyWebsite(poi.url).socialUrl, instagram: classifyWebsite(poi.url).instagram, country: (address?.countryCode?.toUpperCase() ?? data.country ?? null) as Business["country"], email: null, openingHours: null, latitude: p.lat, longitude: p.lon, rating: null, reviews: null, photoRefs: [], photoAttributions: [] };
      const { score, factors } = scoreBusiness(base);
      return [{ ...base, score, scoreFactors: factors }];
    });
    // Search API v2 retorna a paginação dentro de summary; usar o valor efetivo
    // do servidor evita saltos ou repetição quando há páginas parcialmente cheias.
    const summary = payload.summary;
    const page = getTomTomPageProgress(summary, offset, payload.results?.length ?? 0);
    const { totalResults, nextOffset, hasMore } = page;
    const nextPageToken = hasMore ? await signSearchCursor({ v: 1, u: context.userId, q: queryHash, o: nextOffset, ...(position ? { lat: position.lat, lon: position.lon } : {}), exp: Date.now() + SEARCH_CURSOR_TTL_MS }, cursorKey) : null;
    return { ok: true, outcome: { businesses, total: totalResults, truncated: hasMore, cached: false, areaLabel: [data.city, data.state, data.country].filter(Boolean).join(" · "), nextPageToken, coverage: { queries: 1, requests: 1, rawResults: rawResults.length, validationDiscarded, outsideRadiusRemoved: 0, duplicatesRemoved: 0, areasSearched: [query], pendingAreas: 0, hasMoreAreas: false, notes: ["Resultados de pontos de interesse fornecidos pelo TomTom."] } } };
  } catch (error) {
    const e = error as Error;
    if (e.name === "TimeoutError" || e.name === "AbortError") return { ok: false, code: "timeout", message: "A consulta ao TomTom demorou mais que o esperado." };
    return { ok: false, code: "rede", message: "Não foi possível consultar o TomTom.", detail: e.message };
  }
});
