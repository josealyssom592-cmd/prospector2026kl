/** Mensagens do mapa de resultados (sem a chave pública, o SDK nem é carregado). */
export const MAP_KEY_MISSING_MESSAGE = "Mapa desativado: chave pública do mapa não configurada.";

/** Devolve o motivo de o mapa não poder ser exibido, ou null quando pode. */
export function mapUnavailableReason(browserKey: string | undefined | null): string | null {
  return browserKey && browserKey.trim() ? null : MAP_KEY_MISSING_MESSAGE;
}

/**
 * Estilo MapLibre com os blocos raster da API Map Display da TomTom. Usa só a chave pública do
 * mapa (restrita por domínio) — nunca a chave da Search API, que fica no servidor.
 */
export function tomtomRasterStyle(browserKey: string) {
  const key = encodeURIComponent(browserKey.trim());
  return {
    version: 8 as const,
    sources: {
      tomtom: {
        type: "raster" as const,
        tiles: [`https://api.tomtom.com/map/1/tile/basic/main/{z}/{x}/{y}.png?key=${key}&tileSize=256&view=Unified&language=pt-BR`],
        tileSize: 256,
        maxzoom: 22,
        attribution: "© TomTom",
      },
    },
    layers: [{ id: "tomtom-basic", type: "raster" as const, source: "tomtom" }],
  };
}
