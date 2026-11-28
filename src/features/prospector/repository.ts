import { getTomTomPlaceDetails, searchTomTomBusinesses } from "@/lib/tomtom-search.functions";
import type { Business, SearchCriteria, SearchOutcome } from "@/types";
import type { USSearchResult } from "@/lib/business-search-us.functions";

type SearchResult = { ok: true; outcome: SearchOutcome } | { ok: false; code: string; message: string; detail?: string };

async function tomTomSearch(criteria: SearchCriteria): Promise<USSearchResult> {
  try {
    return await searchTomTomBusinesses({ data: {
      country: criteria.country,
      category: criteria.category,
      city: criteria.city,
      state: criteria.state,
      term: criteria.term,
      ...(criteria.limit !== undefined ? { limit: criteria.limit } : {}),
    } }) as USSearchResult;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, code: "rede", message: "Não foi possível iniciar a busca TomTom. Tente novamente.", detail };
  }
}

export interface BusinessSearchRepository { readonly sourceName: string; search: (criteria: SearchCriteria) => Promise<SearchResult | USSearchResult>; }
export interface PlaceDetailsRepository { readonly sourceName: string; detailsFor: (business: Business) => Promise<unknown>; }
export interface PhotoProvider { readonly sourceName: string; photosFor: (business: Business) => Promise<{ url: string; alt: string }[]>; }
export interface MapProvider { readonly sourceName: string; readonly configured: boolean; readonly browserKey: string | undefined; }

export const TomTomBusinessSearchRepository: BusinessSearchRepository = {
  sourceName: "TomTom",
  search: tomTomSearch,
};

export const TomTomDetailsRepository: PlaceDetailsRepository = {
  sourceName: "TomTom",
  detailsFor: (business) => getTomTomPlaceDetails({ data: { placeId: business.placeId } }),
};

export const TomTomPhotoProvider: PhotoProvider = {
  sourceName: "TomTom",
  photosFor: async () => [],
};

export const MapboxProvider: MapProvider = {
  sourceName: "Mapbox",
  browserKey: import.meta.env["VITE_MAPBOX_PUBLIC_TOKEN"] as string | undefined,
  configured: !!import.meta.env["VITE_MAPBOX_PUBLIC_TOKEN"],
};

export const businessSearchRepository = TomTomBusinessSearchRepository;
export const placeDetailsRepository = TomTomDetailsRepository;
export const photoProvider = TomTomPhotoProvider;
export const mapProvider = MapboxProvider;
export type { SearchOutcome, SearchResult };
