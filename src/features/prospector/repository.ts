import { getTomTomPlaceDetails, searchTomTomBusinesses } from "@/lib/tomtom-search.functions";
import type { Business, SearchCriteria, SearchOutcome } from "@/types";
import type { QuotaSnapshot } from "@/lib/search-quota";
import { isUnauthorizedError } from "@/features/auth/auth-core";
import { DEMO_SOURCE, demoSearch, isDemoBusiness, isDemoSearchEnabled } from "./demo-search";

type SearchResult = { ok: true; outcome: SearchOutcome; quota?: QuotaSnapshot } | { ok: false; code: string; message: string; detail?: string | undefined; quota?: QuotaSnapshot };

/** Avisa a tela para reler o lote de pesquisas (fonte da verdade: banco, via get_my_search_quota). */
export const QUOTA_CHANGED_EVENT = "prospector:search-quota-changed";
function notifyQuotaChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(QUOTA_CHANGED_EVENT));
}

async function tomTomSearch(criteria: SearchCriteria): Promise<SearchResult> {
  // Cada nova pesquisa intencional tem um identificador próprio; um retry técnico reutiliza o mesmo
  // identificador e o servidor não desconta de novo. Páginas seguintes (pageToken) não consomem.
  const requestId = criteria.pageToken ? undefined : crypto.randomUUID();
  const first = await tomTomSearchOnce(criteria, requestId);
  // Retry só para falha de transporte (resposta perdida); erros do servidor/provedor já tiveram retry lá.
  const retry = !first.ok && "transport" in first && !criteria.pageToken;
  const result = retry ? await tomTomSearchOnce(criteria, requestId) : first;
  if (!criteria.pageToken) notifyQuotaChanged();
  return result;
}

async function tomTomSearchOnce(criteria: SearchCriteria, requestId: string | undefined): Promise<SearchResult | (Extract<SearchResult, { ok: false }> & { transport: true })> {
  try {
    // Todo país, incluindo o Brasil, usa a Search API v2 da TomTom pelo servidor.
    // A primeira localidade explícita mantém a busca ancorada em uma área concreta,
    // inclusive no modo rápido, sem recorrer a outro provedor.
    const location = criteria.locations?.find(Boolean) || criteria.city;
    return await searchTomTomBusinesses({ data: {
      country: criteria.country ?? "BR",
      category: criteria.category,
      city: location,
      state: criteria.state,
      term: criteria.term,
      // Várias localidades: o servidor percorre uma por vez, com o cursor da mesma pesquisa.
      ...(criteria.locations && criteria.locations.filter(Boolean).length > 1 ? { locations: criteria.locations.filter(Boolean).slice(0, 10) } : {}),
      ...(criteria.limit !== undefined ? { limit: criteria.limit } : {}),
      ...(criteria.pageToken ? { pageToken: criteria.pageToken } : {}),
      ...(requestId ? { requestId } : {}),
    } });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    // A sessão é verificada no servidor (requireSupabaseAuth); sem ela a busca não é executada.
    if (isUnauthorizedError(detail)) return { ok: false, code: "auth", message: "Entre na sua conta para pesquisar empresas.", detail };
    return { ok: false, code: "rede", message: "Não foi possível iniciar a busca. Tente novamente.", detail, transport: true as const };
  }
}

export interface BusinessSearchRepository { readonly sourceName: string; search: (criteria: SearchCriteria) => Promise<SearchResult>; }
export interface PlaceDetailsRepository { readonly sourceName: string; detailsFor: (business: Business) => Promise<PlaceDetailsResult>; }
export interface PhotoProvider { readonly sourceName: string; photosFor: (business: Business) => Promise<{ url: string; alt: string }[]>; }
export interface MapProvider { readonly sourceName: string; readonly configured: boolean; readonly browserKey: string | undefined; }

export const TomTomBusinessSearchRepository: BusinessSearchRepository = {
  sourceName: "TomTom",
  search: tomTomSearch,
};

const tomTomDetails = (business: Business) => getTomTomPlaceDetails({ data: { placeId: business.placeId } }).catch(() => ({ ok: false as const, code: "auth" as const, message: "Entre na sua conta para ver os detalhes." }));
type PlaceDetailsResult = Awaited<ReturnType<typeof tomTomDetails>> | typeof DEMO_DETAILS;
const DEMO_DETAILS = {
  ok: false as const,
  code: "demo" as const,
  message: "Empresa fictícia do modo demonstração: sem detalhes na fonte.",
};

export const TomTomDetailsRepository: PlaceDetailsRepository = {
  sourceName: "TomTom",
  // Sem sessão o servidor recusa; os detalhes são opcionais e não devem quebrar a tela.
  detailsFor: (business) =>
    isDemoBusiness(business) ? Promise.resolve(DEMO_DETAILS) : tomTomDetails(business),
};

export const TomTomPhotoProvider: PhotoProvider = {
  sourceName: "TomTom",
  photosFor: async () => [],
};

// O SDK de mapas exige uma chave pública, restrita ao domínio no painel TomTom.
// A chave TOMTOM_API_KEY continua exclusivamente no servidor para a Search API.
export const TomTomMapProvider: MapProvider = {
  sourceName: "TomTom",
  browserKey: import.meta.env.VITE_TOMTOM_MAP_KEY,
  configured: !!import.meta.env.VITE_TOMTOM_MAP_KEY,
};

/** Somente em desenvolvimento e com VITE_SEARCH_DEMO=true: empresas fictícias, sem TomTom. */
export const DemoBusinessSearchRepository: BusinessSearchRepository = {
  sourceName: DEMO_SOURCE,
  search: demoSearch,
};

export const searchDemoMode = isDemoSearchEnabled();
export const businessSearchRepository = searchDemoMode
  ? DemoBusinessSearchRepository
  : TomTomBusinessSearchRepository;
export const placeDetailsRepository = TomTomDetailsRepository;
export const photoProvider = TomTomPhotoProvider;
export const mapProvider = TomTomMapProvider;
export type { SearchOutcome, SearchResult };
