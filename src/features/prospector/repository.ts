import { getTomTomPlaceDetails, searchTomTomBusinesses } from "@/lib/tomtom-search.functions";
import { searchBusinesses } from "@/lib/business-search.functions";
import type { Business, SearchCriteria, SearchOutcome } from "@/types";

type SearchResult = { ok: true; outcome: SearchOutcome } | { ok: false; code: string; message: string; detail?: string };

async function tomTomSearch(criteria: SearchCriteria): Promise<SearchResult> {
  try {
    // A busca brasileira continua no fluxo Google existente; somente os demais países usam TomTom.
    if ((criteria.country ?? "BR") === "BR") {
      return await searchBusinesses({ data: {
        category: criteria.category,
        city: criteria.city,
        state: criteria.state,
        ...(criteria.locations ? { locations: criteria.locations } : {}),
        ...(criteria.term ? { term: criteria.term } : {}),
        ...(criteria.limit !== undefined ? { limit: criteria.limit } : {}),
        ...(criteria.pageToken ? { pageToken: criteria.pageToken } : {}),
        ...(criteria.discoveryOffset !== undefined ? { discoveryOffset: criteria.discoveryOffset } : {}),
      } });
    }
    return await searchTomTomBusinesses({ data: {
      country: criteria.country,
      category: criteria.category,
      city: criteria.city,
      state: criteria.state,
      term: criteria.term,
      ...(criteria.limit !== undefined ? { limit: criteria.limit } : {}),
    } });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, code: "rede", message: "Não foi possível iniciar a busca. Tente novamente.", detail };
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
