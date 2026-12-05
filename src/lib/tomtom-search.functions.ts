import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { scoreBusiness } from "@/features/prospector/scoring";
import { classifyWebsite } from "@/features/prospector/website";
import type { Business, SearchOutcome } from "@/types";
import { SEARCH_COUNTRIES, localCityName, tomTomLanguage } from "@/data/countries";
import { belongsToState, planSearchAreas } from "./search-areas";
import { createProviderGuard, ProviderGuardError, providerLimitsFromEnv } from "./provider-guard";
import { commitSearchUnit, quotaBlockedMessage, releaseSearchUnit, reserveSearchUnit, type QuotaSnapshot, type Rpc } from "./search-quota";

// Somente os 7 destinos permitidos; sem país, a busca é no Brasil (nunca sem countrySet).
const inputSchema = z.object({ country: z.enum(SEARCH_COUNTRIES).default("BR"), category: z.string().trim().min(1).max(100), city: z.string().trim().max(120).optional(), state: z.string().trim().max(120).optional(), term: z.string().trim().max(120).optional(), locations: z.array(z.string().trim().min(1).max(120)).max(10).optional(), limit: z.number().int().min(5).max(100).optional(), pageToken: z.string().min(1).max(2048).optional(), requestId: z.string().uuid().optional() }).transform((data) => ({ ...data, city: localCityName(data.country, data.city) }));
type Result = { ok: true; outcome: SearchOutcome; quota?: QuotaSnapshot } | { ok: false; code: "config" | "permissao" | "rate-limit" | "timeout" | "rede" | "vazio" | "local" | "limite" | "cursor" | "cota" | "indisponivel"; message: string; detail?: string | undefined; quota?: QuotaSnapshot };

/** Teto documentado de offset da Search API (ofs); acima disso a TomTom recusa a consulta. */
export const TOMTOM_MAX_OFFSET = 1900;

type SearchInput = z.infer<typeof inputSchema>;

/** Categoria no idioma pedido (classificação localizada da TomTom); senão a categoria bruta. */
/**
 * Na API real a TomTom envia as categorias só em inglês (verificado no smoke de 2026-12-05).
 * A interface é em português: traduz as categorias mais comuns por palavra-chave.
 */
const CATEGORY_PT: [RegExp, string][] = [
  [/hairdresser|barber/, "Cabeleireiro / barbearia"],
  [/beauty|nail|spa\b|cosmetic/, "Salão de beleza / estética"],
  [/bakery|bakeries|pastry/, "Padaria / confeitaria"],
  [/cafe|coffee|tea house/, "Cafeteria"],
  [/\bpub\b|\bbar\b|nightlife|night club|wine/, "Bar"],
  [/restaurant|cuisine|pizza|steak|fast food|grill|burger|sushi|mediterranean|italian|japanese|chinese|brazilian|portuguese|french|mexican|spanish|seafood|vegetarian|buffet|snack/, "Restaurante"],
  [/pharmac|drug ?store|chemist/, "Farmácia"],
  [/dentist|dental/, "Dentista"],
  [/veterinar/, "Veterinário"],
  [/\bpet/, "Pet shop"],
  [/doctor|medical|clinic|hospital|health|physiotherap/, "Clínica / saúde"],
  [/hotel|motel|hostel|guest house|bed breakfast|resort|accommodation/, "Hospedagem"],
  [/fitness|gym|sports center|sport center|yoga|pilates/, "Academia"],
  [/car repair|garage|car wash|tyre|tire|auto|motorcycle/, "Serviços automotivos"],
  [/real estate/, "Imobiliária"],
  [/school|college|university|education|language|driving/, "Escola / educação"],
  [/supermarket|hypermarket|grocer|market|convenience/, "Mercado"],
  [/lawyer|legal|notary/, "Advocacia"],
  [/account|tax/, "Contabilidade"],
  [/florist|flower/, "Floricultura"],
  [/clothing|fashion|shoe|boutique/, "Loja de roupas / calçados"],
  [/furniture|home|hardware|electrical|electronics/, "Loja de casa / construção"],
  [/shop|store|retail/, "Loja"],
];

export function translateCategory(raw: string | null | undefined): string | null {
  const text = raw?.toLowerCase().trim();
  if (!text) return null;
  return CATEGORY_PT.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** Nome localizado da TomTom > tradução das categorias > categoria pesquisada > categoria bruta. */
export function poiCategory(poi: TomTomItem["poi"], language: string, searched?: string | null): string | null {
  const names = poi?.classifications?.[0]?.names ?? [];
  const lang = language.toLowerCase();
  const base = lang.split("-")[0] ?? lang;
  const localized = names.find((n) => n.nameLocale?.toLowerCase() === lang) ?? names.find((n) => n.nameLocale?.toLowerCase().split("-")[0] === base);
  if (localized?.name?.trim()) return localized.name.trim();
  const categories = poi?.categories ?? [];
  for (const category of categories) {
    const pt = translateCategory(category);
    if (pt) return pt;
  }
  return searched?.trim() || categories[0] || null;
}
type TomTomItem = { id?: string; poi?: { name?: string; phone?: string; url?: string; categories?: string[]; classifications?: { code?: string; names?: { nameLocale?: string; name?: string }[] }[] }; address?: { freeformAddress?: string; streetName?: string; streetNumber?: string; municipality?: string; countryCode?: string; country?: string; postalCode?: string; municipalitySubdivision?: string; countrySubdivision?: string }; position?: { lat?: number; lon?: number }; score?: number };
type TomTomError = { detailedError?: { code?: string; message?: string }; error?: { code?: string; message?: string }; message?: string };

const TOMTOM_POI_SEARCH_ENDPOINT = "https://api.tomtom.com/search/2/poiSearch";

/** Segredo do servidor; "disabled" é o marcador do script local para "não configurado". */
function serverSecret(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value !== "disabled" ? value : undefined;
}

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

/** Em produção o navegador não recebe detalhes internos do provedor (ficam só no log do servidor). */
function publicDetail(detail: string | undefined) {
  return process.env["NODE_ENV"] === "production" ? undefined : detail;
}

type Fetcher = (url: string) => Promise<Response>;

async function providerTools() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const rpc: Rpc = (fn, args) => supabaseAdmin.rpc(fn as never, args as never) as never;
  const guard = createProviderGuard({ rpc, ...providerLimitsFromEnv(process.env) });
  return { rpc, guard };
}

function guardFailure(error: ProviderGuardError): Result {
  return { ok: false, code: error.code === "open" ? "indisponivel" : "rate-limit", message: error.message };
}

/** Raio da busca ao redor do centro geocodificado da cidade (metros). */
export const TOMTOM_SEARCH_RADIUS_M = 20000;

/**
 * Com o centro da cidade conhecido, a consulta leva só o termo/categoria e a área vem de
 * lat/lon + raio (filtro oficial da API). Colocar a cidade no texto restringe os POIs aos
 * que têm o nome da cidade e reduz muito os resultados. Sem centro, mantém a cidade no texto.
 */
export function buildTomTomSearchUrl(data: SearchInput & { offset?: number }, key: string, position?: { lat: number; lon: number } | null): string {
  const what = data.term || data.category;
  const query = position ? what : [what, data.city, data.state].filter(Boolean).join(" ");
  const language = tomTomLanguage(data.country);
  const params = new URLSearchParams({ key, limit: String(data.limit ?? 100), ofs: String(data.offset ?? 0), language });
  if (data.country) params.set("countrySet", data.country.toUpperCase());
  if (position) {
    params.set("lat", String(position.lat));
    params.set("lon", String(position.lon));
    params.set("radius", String(TOMTOM_SEARCH_RADIUS_M));
  }
  return `${TOMTOM_POI_SEARCH_ENDPOINT}/${encodeURIComponent(query)}.json?${params}`;
}

/** Calcula a próxima página somente a partir dos metadados oficiais da Search API v2. */
export function getTomTomPageProgress(summary: { totalResults?: number; numResults?: number; offset?: number } | undefined, requestedOffset: number, receivedCount: number) {
  const offset = summary?.offset ?? requestedOffset;
  const numResults = summary?.numResults ?? receivedCount;
  const totalResults = summary?.totalResults ?? offset + numResults;
  const nextOffset = offset + numResults;
  // Validado em 2026-12-04: na busca por raio o TomTom informa no máximo 100 resultados e a
  // página seguinte volta vazia; confiar em totalResults evita um "Carregar mais" sem efeito.
  return { offset, numResults, totalResults, nextOffset, hasMore: numResults > 0 && nextOffset < totalResults && nextOffset <= TOMTOM_MAX_OFFSET };
}

/**
 * Cache curto, só em memória da instância, do centro geocodificado de "país|cidade|estado" (dado público,
 * sem nada da conta) + deduplicação de pedidos simultâneos. Metade das chamadas ao provedor por pesquisa
 * repetida na mesma cidade. Não persiste respostas da TomTom em banco.
 */
type Point = { lat: number; lon: number } | null;
/**
 * Retenção do centro geocodificado: DESLIGADA por padrão (0) até o proprietário confirmar nos termos
 * da TomTom que o cache é permitido. Ligar com TOMTOM_GEOCODE_CACHE_MS (máx. 6 h). Pedidos simultâneos
 * iguais continuam compartilhando a mesma chamada (sem armazenar nada).
 */
export function geocodeCacheTtl(env: Record<string, string | undefined> = process.env): number {
  const ms = Number(env["TOMTOM_GEOCODE_CACHE_MS"] ?? 0);
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 6 * 60 * 60 * 1000) : 0;
}
const GEO_MAX = 500;
const geoCache = new Map<string, { at: number; point: Point }>();
const geoInflight = new Map<string, Promise<Point>>();
/** O centro desta área já está no cache desta instância (não precisa de chamada ao provedor). */
export function geocodeCached(data: Pick<SearchInput, "country" | "city" | "state">, now = Date.now()) {
  const hit = geoCache.get(geocodeCacheKey(data));
  return !!hit && now - hit.at < geocodeCacheTtl();
}

export function geocodeCacheKey(data: Pick<SearchInput, "country" | "city" | "state">) {
  return [data.country ?? "BR", data.city ?? "", data.state ?? ""].map((v) => v.trim().toLocaleLowerCase("pt-BR")).join("|");
}

/** Resolve a área pesquisada no servidor para ancorar a busca de POIs no local correto. */
async function geocodeTomTomLocation(data: SearchInput, key: string, fetcher: Fetcher, now = Date.now()): Promise<Point> {
  const location = [data.city, data.state].filter(Boolean).join(", ");
  if (!location) return null;
  const cacheKey = geocodeCacheKey(data);
  const hit = geoCache.get(cacheKey);
  if (hit && now - hit.at < geocodeCacheTtl()) return hit.point;
  const running = geoInflight.get(cacheKey);
  if (running) return running;
  const job = geocodeUncached(data, location, key, fetcher).then((point) => {
    if (point && geocodeCacheTtl() > 0) {
      if (geoCache.size >= GEO_MAX) geoCache.delete(geoCache.keys().next().value as string);
      geoCache.set(cacheKey, { at: now, point });
    }
    return point;
  });
  geoInflight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    geoInflight.delete(cacheKey);
  }
}

async function geocodeUncached(data: SearchInput, location: string, key: string, fetcher: Fetcher): Promise<Point> {
  // O país vai só em countrySet: o centro geocodificado sempre pertence ao destino escolhido.
  const params = new URLSearchParams({ key, limit: "1", language: tomTomLanguage(data.country) });
  if (data.country) params.set("countrySet", data.country.toUpperCase());
  try {
    const response = await fetcher(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(location)}.json?${params}`);
    if (!response.ok) return null;
    const payload = await response.json() as { results?: Array<{ position?: { lat?: number; lon?: number } }> };
    const position = payload.results?.[0]?.position;
    return typeof position?.lat === "number" && typeof position.lon === "number" ? { lat: position.lat, lon: position.lon } : null;
  } catch (error) {
    // Proteção global (fila/circuito) deve interromper a pesquisa; falha pontual não bloqueia.
    if (error instanceof ProviderGuardError) throw error;
    return null;
  }
}

export const getTomTomPlaceDetails = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).validator((data: unknown) => z.object({ placeId: z.string().trim().min(1).max(300) }).parse(data)).handler(async ({ data, context }) => {
  const key = serverSecret("TOMTOM_API_KEY");
  if (!key) return { ok: false as const, code: "config" as const, message: "A busca global ainda não está configurada." };
  try {
    const { enforceOperationLimit } = await import("./operation-limit.server");
    await enforceOperationLimit("details", context.userId);
  } catch (error) {
    return { ok: false as const, code: "rate-limit" as const, message: error instanceof Error ? error.message : "Limite de consultas atingido." };
  }
  try {
    const { guard } = await providerTools();
    const response = await guard.fetch(`https://api.tomtom.com/search/2/poiDetails/${encodeURIComponent(data.placeId)}.json?key=${encodeURIComponent(key)}&language=en-US`);
    if (!response.ok) {
      const detail = tomTomErrorDetail(response.status, await response.text());
      logTomTomFailure("details", response.status, detail);
      return { ok: false as const, code: response.status === 401 ? "config" as const : response.status === 403 ? "permissao" as const : response.status === 429 ? "rate-limit" as const : "rede" as const, message: "Não foi possível consultar os detalhes no TomTom.", detail: publicDetail(detail) };
    }
    const item = await response.json() as { poi?: { name?: string; phone?: string; url?: string; categories?: string[] }; address?: { freeformAddress?: string }; dataSources?: { geometry?: { id?: string } } };
    const website = classifyWebsite(item.poi?.url);
    return { ok: true as const, details: { openingHours: null, phone: item.poi?.phone ?? null, website: website.website, category: item.poi?.categories?.[0] ?? null, address: item.address?.freeformAddress ?? null, mapsUrl: null, rating: null, reviews: null, description: null, publicReviews: [], photoRefs: [], photoAttributions: [] } };
  } catch (error) {
    if (error instanceof ProviderGuardError) return { ok: false as const, code: "rate-limit" as const, message: error.message };
    return { ok: false as const, code: "rede" as const, message: "Não foi possível consultar os detalhes no TomTom.", detail: publicDetail(error instanceof Error ? error.message : String(error)) };
  }
});

export const searchTomTomBusinesses = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).validator((data: unknown) => inputSchema.parse(data)).handler(async ({ data, context }): Promise<Result> => {
  const key = serverSecret("TOMTOM_API_KEY");
  if (!key) return { ok: false, code: "config", message: "A busca global ainda não está configurada.", detail: "TOMTOM_API_KEY ausente no ambiente do servidor." };
  // Segredo próprio para assinar a continuação; a chave de serviço fica só como alternativa.
  const cursorSecret = serverSecret("SEARCH_CURSOR_SECRET") ?? serverSecret("SUPABASE_SERVICE_ROLE_KEY");
  if (!cursorSecret) return { ok: false, code: "config", message: "A busca ainda não está configurada.", detail: "Segredo do servidor ausente para assinar a continuação." };
  const { deriveCursorKey, searchCriteriaHash, signSearchCursor, verifySearchCursor, SEARCH_CURSOR_TTL_MS } = await import("./search-cursor.server");
  const cursorKey = await deriveCursorKey(cursorSecret);
  const queryHash = await searchCriteriaHash(data);
  // Continuação da mesma pesquisa: cursor assinado pelo servidor, sem consumir nova unidade.
  let offset = 0;
  let areaIndex = 0;
  let position: { lat: number; lon: number } | null = null;
  if (data.pageToken) {
    const check = await verifySearchCursor(data.pageToken, cursorKey, { userId: context.userId, queryHash });
    if (!check.ok) return { ok: false, code: "cursor", message: "Esta continuação expirou ou não pertence a esta pesquisa. Faça a pesquisa novamente.", detail: `cursor:${check.reason}` };
    offset = check.payload.o;
    areaIndex = check.payload.a ?? 0;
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
  const { rpc, guard } = await providerTools();
  // Nova pesquisa consome 1 unidade do lote de 10 (reserva atômica e idempotente no banco).
  // A continuação (pageToken) da mesma pesquisa não consome.
  let requestId: string | null = null;
  if (!data.pageToken) {
    requestId = data.requestId ?? crypto.randomUUID();
    const reserved = await reserveSearchUnit(rpc, context.userId, requestId, data);
    if (!reserved.ok) return { ok: false, code: "cota", message: quotaBlockedMessage(reserved), quota: { used: reserved.used, limit: reserved.limit, unlockAt: reserved.unlockAt } };
  }
  const result = await runTomTomSearch(data, key, guard.fetch, offset, position, context.userId, queryHash, cursorKey, { signSearchCursor, SEARCH_CURSOR_TTL_MS }, guard.admit, areaIndex);
  if (!requestId) return result;
  // Só desconta quando a pesquisa foi processada; falha do provedor/rede/validação devolve a unidade.
  if (result.ok) {
    const quota = await commitSearchUnit(rpc, context.userId, requestId, result.outcome.businesses.length);
    return quota ? { ...result, quota } : result;
  }
  const quota = await releaseSearchUnit(rpc, context.userId, requestId, result.code);
  return quota ? { ...result, quota } : result;
});

type CursorTools = Pick<Awaited<typeof import("./search-cursor.server")>, "signSearchCursor" | "SEARCH_CURSOR_TTL_MS">;

export async function runTomTomSearch(data: SearchInput, key: string, fetcher: Fetcher, offset: number, initialPosition: { lat: number; lon: number } | null, userId: string, queryHash: string, cursorKey: Uint8Array, { signSearchCursor, SEARCH_CURSOR_TTL_MS }: CursorTools, admit?: (calls: number) => Promise<void>, areaIndex = 0): Promise<Result> {
  // Pesquisa por estado/localidades: percorre as cidades uma a uma (uma área por pedido), com o índice no cursor.
  const areas = planSearchAreas(data);
  if (areas && areaIndex >= areas.length) return { ok: false, code: "cursor", message: "Esta continuação não pertence a esta pesquisa. Faça a pesquisa novamente.", detail: "cursor:area" };
  const area = areas ? localCityName(data.country, areas[areaIndex]) : data.city;
  const target: SearchInput = { ...data, city: area };
  let position = initialPosition;
  try {
    // Reserva na fila global, de uma vez, todas as chamadas desta etapa (geocodificação só se
    // o centro da cidade não estiver em cache): ou a pesquisa entra inteira, ou é recusada sem gasto.
    const needsGeocode = !position && !!(target.city || target.state) && !geocodeCached(target);
    if (admit) await admit(needsGeocode ? 2 : 1);
    // A geocodificação acontece só na primeira página; a continuação reutiliza o centro do cursor.
    // Só geocodifica quando há cidade/estado: sem área, a busca fica restrita ao país.
    if (!position && (target.city || target.state)) position = await geocodeTomTomLocation(target, key, fetcher);
    const searchUrl = new URL(buildTomTomSearchUrl({ ...target, offset }, key, position));
    const response = await fetcher(searchUrl.toString());
    if (!response.ok) {
      const detail = tomTomErrorDetail(response.status, await response.text());
      logTomTomFailure("search", response.status, detail);
      if (response.status === 400) return { ok: false, code: "local", message: "O TomTom não aceitou os dados da busca. Revise o termo e a localização.", detail: publicDetail(detail) };
      if (response.status === 401) return { ok: false, code: "config", message: "A chave do TomTom está ausente ou é inválida.", detail: publicDetail(detail) };
      if (response.status === 403) return { ok: false, code: "permissao", message: "A chave do TomTom não tem acesso à API Search.", detail: publicDetail(detail) };
      if (response.status === 429) return { ok: false, code: "rate-limit", message: "Limite de consultas do TomTom atingido. Aguarde e tente novamente.", detail: publicDetail(detail) };
      return { ok: false, code: "rede", message: response.status >= 500 ? "O TomTom está indisponível no momento. Tente novamente." : "O TomTom não concluiu a consulta.", detail: publicDetail(detail) };
    }
    const payload = await response.json() as { results?: TomTomItem[]; summary?: { totalResults?: number; numResults?: number; offset?: number } };
    const query = [target.term || target.category, target.city, target.state].filter(Boolean).join(" ");
    let validationDiscarded = 0;
    let otherCountryDiscarded = 0;
    let otherStateDiscarded = 0;
    const rawResults = payload.results ?? [];
    const businesses: Business[] = rawResults.flatMap((item): Business[] => {
      const p = item.position, poi = item.poi, address = item.address;
      if (!item.id || !poi?.name || !p || typeof p.lat !== "number" || typeof p.lon !== "number") { validationDiscarded += 1; return []; }
      // Defesa extra além do countrySet: nunca entregar empresa de outro país.
      const itemCountry = address?.countryCode?.toUpperCase();
      if (itemCountry && itemCountry !== data.country) { otherCountryDiscarded += 1; return []; }
      // Raio de 20 km perto da divisa pode alcançar outro estado: no Brasil, descarta.
      if (!belongsToState(data.country, data.state, address?.countrySubdivision)) { otherStateDiscarded += 1; return []; }
      const base = { id: item.id, externalId: item.id, placeId: item.id, source: "TomTom", sourceUrl: null, mapsUrl: null, name: poi.name, category: poiCategory(poi, tomTomLanguage(data.country), data.term?.trim() ? null : data.category) ?? data.category, street: address?.streetName ?? null, houseNumber: address?.streetNumber ?? null, neighborhood: address?.municipalitySubdivision ?? null, city: address?.municipality ?? null, state: address?.countrySubdivision ?? null, postalCode: address?.postalCode ?? null, address: address?.freeformAddress ?? null, phone: poi.phone ?? null, website: classifyWebsite(poi.url).website, socialUrl: classifyWebsite(poi.url).socialUrl, instagram: classifyWebsite(poi.url).instagram, country: itemCountry ?? data.country, email: null, openingHours: null, latitude: p.lat, longitude: p.lon, rating: null, reviews: null, photoRefs: [], photoAttributions: [] };
      const { score, factors } = scoreBusiness(base);
      return [{ ...base, score, scoreFactors: factors }];
    });
    // Search API v2 retorna a paginação dentro de summary; usar o valor efetivo
    // do servidor evita saltos ou repetição quando há páginas parcialmente cheias.
    const summary = payload.summary;
    const page = getTomTomPageProgress(summary, offset, payload.results?.length ?? 0);
    const { totalResults, nextOffset, hasMore } = page;
    // Próximo passo: mais páginas desta cidade; senão a próxima cidade planejada (sem centro: geocodifica lá).
    const nextArea = !hasMore && areas && areaIndex + 1 < areas.length ? areaIndex + 1 : null;
    const base = { v: 1 as const, u: userId, q: queryHash, exp: Date.now() + SEARCH_CURSOR_TTL_MS };
    const nextPageToken = hasMore
      ? await signSearchCursor({ ...base, o: nextOffset, ...(areas ? { a: areaIndex } : {}), ...(position ? { lat: position.lat, lon: position.lon } : {}) }, cursorKey)
      : nextArea !== null ? await signSearchCursor({ ...base, o: 0, a: nextArea }, cursorKey) : null;
    const pendingAreas = areas ? areas.length - areaIndex - 1 : 0;
    const notes = ["Resultados de pontos de interesse fornecidos pelo TomTom."];
    if (areas) notes.push(`Cidade ${areaIndex + 1} de ${areas.length}: ${area}.`);
    if (otherStateDiscarded) notes.push(`${otherStateDiscarded} empresa(s) de outro estado descartada(s).`);
    return { ok: true, outcome: { businesses, total: totalResults, truncated: !!nextPageToken, cached: false, areaLabel: [area, data.state, data.country].filter(Boolean).join(" · "), nextPageToken, coverage: { queries: 1, requests: 1, rawResults: rawResults.length, validationDiscarded, otherCountryDiscarded, outsideRadiusRemoved: otherStateDiscarded, duplicatesRemoved: 0, areasSearched: [query], pendingAreas, hasMoreAreas: false, notes } } };
  } catch (error) {
    if (error instanceof ProviderGuardError) return guardFailure(error);
    const e = error as Error;
    if (e.name === "TimeoutError" || e.name === "AbortError") return { ok: false, code: "timeout", message: "A consulta ao TomTom demorou mais que o esperado." };
    return { ok: false, code: "rede", message: "Não foi possível consultar o TomTom.", detail: publicDetail(e.message) };
  }
}
