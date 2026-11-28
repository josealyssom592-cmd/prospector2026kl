import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Business } from "@/types";
import type { Map as LeafletMap, Marker } from "leaflet";

/** Limite de marcadores renderizados para manter o mapa fluido. */
const MAX_MARKERS = 60;
const MAPBOX_TOKEN = import.meta.env["VITE_MAPBOX_PUBLIC_TOKEN"] as string | undefined;

export default function ResultsMap({ businesses, onSelect }: { businesses: Business[]; onSelect: (business: Business) => void }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  const [error, setError] = useState<string | null>(null);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let alive = true;
    let map: LeafletMap | null = null;
    if (!MAPBOX_TOKEN) {
      setError("Mapbox não está configurado. Adicione a chave pública do Mapbox para exibir o mapa.");
      return;
    }
    void import("leaflet").then((L) => {
      if (!alive || !containerRef.current) return;
      map = L.map(containerRef.current, { scrollWheelZoom: false, attributionControl: true }).setView([-14.24, -51.93], 4);
      L.tileLayer(`https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}?access_token=${encodeURIComponent(MAPBOX_TOKEN)}`, {
        tileSize: 256,
        maxZoom: 19,
        attribution: '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      markerLayer = L.layerGroup().addTo(map);
      mapRef.current = map;
      (map as LeafletMap & { __markers?: Marker[] }).__markers = [];
    }).catch(() => alive && setError("Não foi possível carregar o mapa. Verifique sua conexão e tente novamente."));
    return () => {
      alive = false;
      map?.remove();
      mapRef.current = null;
      markersRef.current = [];
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void import("leaflet").then((L) => {
      if (!alive || !mapRef.current) return;
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];
      const shown = businesses.filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude) && Math.abs(b.latitude) <= 90 && Math.abs(b.longitude) <= 180).slice(0, MAX_MARKERS);
      const bounds: [number, number][] = [];
      for (const business of shown) {
        const marker = L.marker([business.latitude, business.longitude], { title: business.name }).addTo(mapRef.current);
        marker.on("click", () => onSelectRef.current(business));
        markersRef.current.push(marker);
        bounds.push([business.latitude, business.longitude]);
      }
      if (bounds.length === 1) mapRef.current.setView(bounds[0], 14);
      else if (bounds.length > 1) mapRef.current.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
    });
    return () => { alive = false; };
  }, [businesses]);

  if (error) return <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">{error}</div>;
  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
      <div className="flex items-center justify-between border-b border-border bg-card px-4 py-3"><div><p className="text-sm font-semibold text-foreground">Distribuição geográfica</p><p className="text-xs text-muted-foreground">Empresas localizadas nos resultados atuais</p></div><span className="rounded-full bg-primary/8 px-2.5 py-1 text-[11px] font-semibold text-primary">Mapa</span></div>
      <div ref={containerRef} className="h-[320px] w-full" role="application" aria-label="Mapa dos resultados" />
      <p className="border-t border-border bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">Mapa © Mapbox · exibindo até {MAX_MARKERS} marcadores</p>
    </div>
  );
}
