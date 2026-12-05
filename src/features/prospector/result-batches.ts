/** Quantas empresas aparecem por lote na lista de resultados. */
export const RESULT_BATCH = 30;

export type BatchState = {
  /** Quantas empresas estão visíveis agora. */
  visible: number;
  /** Quantas empresas já chegaram do servidor para esta pesquisa (após filtros). */
  available: number;
  /** O servidor informou que existe próxima página real da mesma pesquisa. */
  hasMorePages: boolean;
  loading: boolean;
  error: boolean;
};

export type BatchAction = "reveal" | "fetch" | "end" | "wait";

/**
 * Decide o que fazer quando o usuário chega ao fim da lista:
 * - revela mais 30 que já chegaram (sem chamar o provedor);
 * - pede a próxima página real ao servidor (mesma pesquisa, sem nova unidade de cota);
 * - ou encerra. Nunca dispara pedido em paralelo nem repete automaticamente após erro.
 */
export function nextBatchAction(s: BatchState): BatchAction {
  if (s.visible < s.available) return "reveal";
  if (s.loading) return "wait";
  if (s.error) return "wait";
  return s.hasMorePages ? "fetch" : "end";
}

export function revealMore(visible: number, available: number) {
  return Math.min(available, visible + RESULT_BATCH);
}

/**
 * Mantém a ordem de chegada entre páginas: empresas novas entram depois das já exibidas
 * (ordenadas entre si), para a lista não "pular" nem trocar itens já vistos ao carregar mais.
 */
export function stableOrder<T extends { id: string }>(items: readonly T[], rank: Map<string, number>, compare: (a: T, b: T) => number): T[] {
  const known = items.filter((b) => rank.has(b.id));
  const fresh = items.filter((b) => !rank.has(b.id)).sort(compare);
  let next = rank.size;
  for (const b of fresh) rank.set(b.id, next++);
  return [...known.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!), ...fresh];
}
