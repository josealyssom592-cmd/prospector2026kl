import { getTomTomPlaceDetails, searchTomTomBusinesses } from "@/lib/tomtom-search.functions";
import type { Business, SearchCriteria, SearchOutcome } from "@/types";
import { isUnauthorizedError } from "@/features/auth/auth-core";

type SearchResult = { ok: true; outcome: SearchOutcome } | { ok: false; code: string; message: string; detail?: string };

async function tomTomSearch(criteria: SearchCriteria): Promise<SearchResult> {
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
      ...(criteria.limit !== undefined ? { limit: criteria.limit } : {}),
      ...(criteria.pageToken ? { pageToken: criteria.pageToken } : {}),
    } });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    // A sessão é verificada no servidor (requireSupabaseAuth); sem ela a busca não é executada.
    if (isUnauthorizedError(detail)) return { ok: false, code: "auth", message: "Entre na sua conta para pesquisar empresas.", detail };
    return { ok: false, code: "rede", message: "Não foi possível iniciar a busca. Tente novamente.", detail };
  }
}

export interface BusinessSearchRepository { readonly sourceName: string; search: (criteria: SearchCriteria) => Promise<SearchResult>; }
export interface PlaceDetailsRepository { readonly sourceName: string; detailsFor: (business: Business) => Promise<unknown>; }
export interface PhotoProvider { readonly sourceName: string; photosFor: (business: Business) => Promise<{ url: string; alt: string }[]>; }
export interface MapProvider { readonly sourceName: string; readonly configured: boolean; readonly browserKey: string | undefined; }

export const TomTomBusinessSearchRepository: BusinessSearchRepository = {
  sourceName: "TomTom",
  search: tomTomSearch,
};

export const TomTomDetailsRepository: PlaceDetailsRepository = {
  sourceName: "TomTom",
  // Sem sessão o servidor recusa; os detalhes são opcionais e não devem quebrar a tela.
  detailsFor: (business) => getTomTomPlaceDetails({ data: { placeId: business.placeId } }).catch(() => ({ ok: false as const, code: "auth" as const, message: "Entre na sua conta para ver os detalhes." })),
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

export const businessSearchRepository = TomTomBusinessSearchRepository;
export const placeDetailsRepository = TomTomDetailsRepository;
export const photoProvider = TomTomPhotoProvider;
export const mapProvider = TomTomMapProvider;
export type { SearchOutcome, SearchResult };
