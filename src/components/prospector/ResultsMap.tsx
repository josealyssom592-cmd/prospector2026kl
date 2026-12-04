import { useEffect, useRef, useState } from "react";
import "@tomtom-international/web-sdk-maps/dist/maps.css";
import type { Business } from "@/types";
import { MAP_KEY_MISSING_MESSAGE, mapUnavailableReason } from "@/features/prospector/map-config";

/** Limite de marcadores renderizados para manter o mapa fluido. */
const MAX_MARKERS = 60;
const TOMTOM_MAP_KEY = import.meta.env.VITE_TOMTOM_MAP_KEY;
const MAP_UNAVAILABLE = mapUnavailableReason(TOMTOM_MAP_KEY);
const DEFAULT_CENTER: [number, number] = [-51.93, -14.24];
const RADIUS_OPTIONS = [1, 5, 10, 25] as const;

type MapInstance = {
  remove: () => void;
  on: (event: "load", listener: () => void) => void;
  isStyleLoaded: () => boolean;
  getSource: (id: string) => { setData: (data: GeoJSON.Feature<GeoJSON.Polygon>) => void } | undefined;
  addSource: (id: string, source: { type: "geojson"; data: GeoJSON.Feature<GeoJSON.Polygon> }) => void;
  getLayer: (id: string) => unknown;
  addLayer: (layer: Record<string, unknown>) => void;
  fitBounds: (bounds: [[number, number], [number, number]], options: { padding: number; maxZoom: number }) => void;
  setCenter: (center: [number, number]) => void;
  setZoom: (zoom: number) => void;
};

type MarkerInstance = { remove: () => void };

function validBusinesses(businesses: Business[]) {
  return businesses
    .filter((business) => Number.isFinite(business.latitude) && Number.isFinite(business.longitude) && Math.abs(business.latitude) <= 90 && Math.abs(business.longitude) <= 180)
    .slice(0, MAX_MARKERS);
}

function mapCenter(businesses: Business[]): [number, number] {
  if (!businesses.length) return DEFAULT_CENTER;
  return [
    businesses.reduce((total, business) => total + business.longitude, 0) / businesses.length,
    businesses.reduce((total, business) => total + business.latitude, 0) / businesses.length,
  ];
}

function circleFeature(center: [number, number], radiusKm: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const points = 64;
  const earthRadiusKm = 6371.0088;
  const angularDistance = radiusKm / earthRadiusKm;
  const latitude = (center[1] * Math.PI) / 180;
  const longitude = (center[0] * Math.PI) / 180;
  const ring: [number, number][] = [];

  for (let index = 0; index <= points; index += 1) {
    const bearing = (index * 2 * Math.PI) / points;
    const pointLatitude = Math.asin(Math.sin(latitude) * Math.cos(angularDistance) + Math.cos(latitude) * Math.sin(angularDistance) * Math.cos(bearing));
    const pointLongitude = longitude + Math.atan2(Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latitude), Math.cos(angularDistance) - Math.sin(latitude) * Math.sin(pointLatitude));
    ring.push([(pointLongitude * 180) / Math.PI, (pointLatitude * 180) / Math.PI]);
  }

  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
}

function popupContent(business: Business) {
  const content = document.createElement("div");
  content.className = "min-w-44 p-1 font-sans";
  const name = document.createElement("p");
  name.className = "font-semibold text-slate-900";
  name.textContent = business.name;
  const address = document.createElement("p");
  address.className = "mt-1 text-xs leading-relaxed text-slate-600";
  address.textContent = business.address || [business.city, business.state, business.country].filter(Boolean).join(", ") || "Endereço não informado";
  content.append(name, address);
  return content;
}

export default function ResultsMap({ businesses, onSelect }: { businesses: Business[]; onSelect: (business: Business) => void }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const markersRef = useRef<MarkerInstance[]>([]);
  const onSelectRef = useRef(onSelect);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState<(typeof RADIUS_OPTIONS)[number]>(5);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let alive = true;
    let map: MapInstance | null = null;
    if (MAP_UNAVAILABLE || !TOMTOM_MAP_KEY) {
      setError(MAP_UNAVAILABLE ?? MAP_KEY_MISSING_MESSAGE);
      return;
    }

    void import("@tomtom-international/web-sdk-maps").then(({ default: tt }) => {
      if (!alive || !containerRef.current) return;
      map = tt.map({ key: TOMTOM_MAP_KEY, container: containerRef.current, center: DEFAULT_CENTER, zoom: 4, attributionControl: true, scrollZoom: false }) as unknown as MapInstance;
      map.on("load", () => {
        if (!alive || !map) return;
        mapRef.current = map;
        setReady(true);
      });
    }).catch(() => {
      if (alive) setError("Não foi possível carregar o mapa TomTom. Verifique sua conexão e tente novamente.");
    });

    return () => {
      alive = false;
      map?.remove();
      mapRef.current = null;
      markersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    let alive = true;
    const shown = validBusinesses(businesses);
    const center = mapCenter(shown);

    void import("@tomtom-international/web-sdk-maps").then(({ default: tt }) => {
      const map = mapRef.current;
      if (!alive || !map) return;
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];

      for (const business of shown) {
        const marker = new tt.Marker({ color: "#d4521f" }).setLngLat([business.longitude, business.latitude]).setPopup(new tt.Popup({ offset: 28 }).setDOMContent(popupContent(business))).addTo(map as never) as unknown as MarkerInstance & { getElement: () => HTMLElement };
        marker.getElement().addEventListener("click", () => onSelectRef.current(business));
        markersRef.current.push(marker);
      }

      const circle = circleFeature(center, radiusKm);
      const source = map.getSource("search-radius");
      if (source) source.setData(circle);
      else if (map.isStyleLoaded()) {
        map.addSource("search-radius", { type: "geojson", data: circle });
        map.addLayer({ id: "search-radius-fill", type: "fill", source: "search-radius", paint: { "fill-color": "#d4521f", "fill-opacity": 0.12 } });
        map.addLayer({ id: "search-radius-line", type: "line", source: "search-radius", paint: { "line-color": "#b84015", "line-width": 2 } });
      }

      const onlyBusiness = shown[0];
      if (shown.length === 1 && onlyBusiness) {
        map.setCenter([onlyBusiness.longitude, onlyBusiness.latitude]);
        map.setZoom(14);
      } else if (shown.length > 1) {
        const longitudes = shown.map((business) => business.longitude);
        const latitudes = shown.map((business) => business.latitude);
        map.fitBounds([[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]], { padding: 48, maxZoom: 15 });
      }
    });

    return () => { alive = false; };
  }, [businesses, radiusKm, ready]);

  if (error) return <div role="status" className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">{error}</div>;
  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
        <div><p className="text-sm font-semibold text-foreground">Distribuição geográfica</p><p className="text-xs text-muted-foreground">Empresas localizadas nos resultados atuais</p></div>
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">Raio
          <select className="rounded-md border border-input bg-background px-2 py-1 text-foreground" value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value) as (typeof RADIUS_OPTIONS)[number])}>
            {RADIUS_OPTIONS.map((radius) => <option key={radius} value={radius}>{radius} km</option>)}
          </select>
        </label>
      </div>
      <div ref={containerRef} className="h-[320px] w-full" role="application" aria-label="Mapa TomTom dos resultados" />
      <p className="border-t border-border bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">Mapa TomTom · exibindo até {MAX_MARKERS} marcadores · círculo de {radiusKm} km</p>
    </div>
  );
}
