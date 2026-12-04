/** Mensagens do mapa de resultados (sem a chave pública, o SDK nem é carregado). */
export const MAP_KEY_MISSING_MESSAGE = "Mapa desativado: chave pública do mapa não configurada.";

/** Devolve o motivo de o mapa não poder ser exibido, ou null quando pode. */
export function mapUnavailableReason(browserKey: string | undefined | null): string | null {
  return browserKey && browserKey.trim() ? null : MAP_KEY_MISSING_MESSAGE;
}
