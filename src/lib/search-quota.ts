import { effectiveCategory } from "@/features/prospector/effective-criteria";
/**
 * Lote de 10 pesquisas por conta (regra do produto, independente de plano).
 * O contador, o instante do limite e o desbloqueio (limit_reached_at + 24h) vivem no banco
 * (migrações 0009/0010); este módulo só chama as funções SECURITY DEFINER pelo servidor.
 * Não importa nada específico do servidor para poder ser testado e usado no teste de carga.
 */
export type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export const SEARCH_BATCH_LIMIT = 10;

export type QuotaSnapshot = { used: number; limit: number; unlockAt: string | null };
export type ReserveResult =
  | ({ ok: true; replay: boolean } & QuotaSnapshot)
  | ({ ok: false; reason: "blocked" | "pending" | "request_reused" | "unavailable" } & QuotaSnapshot);

export type SearchParams = { country?: string | undefined; category: string; term?: string | undefined; city?: string | undefined; state?: string | undefined };

type RawQuota = { ok?: boolean; reason?: string; used?: number; limit?: number; unlock_at?: string | null; replay?: boolean };

function snapshot(raw: RawQuota): QuotaSnapshot {
  return { used: Number(raw.used ?? 0), limit: Number(raw.limit ?? SEARCH_BATCH_LIMIT), unlockAt: raw.unlock_at ?? null };
}

export async function reserveSearchUnit(rpc: Rpc, userId: string, requestId: string, params: SearchParams): Promise<ReserveResult> {
  const { data, error } = await rpc("reserve_search", {
    p_user: userId,
    p_request: requestId,
    p_country: params.country ?? "BR",
    // Com termo livre a categoria não é usada na busca: o histórico registra só o critério real.
    p_category: effectiveCategory(params),
    p_term: params.term ?? null,
    p_city: params.city ?? null,
    p_state: params.state ?? null,
  });
  if (error || !data || typeof data !== "object") return { ok: false, reason: "unavailable", used: 0, limit: SEARCH_BATCH_LIMIT, unlockAt: null };
  const raw = data as RawQuota;
  if (raw.ok) return { ok: true, replay: !!raw.replay, ...snapshot(raw) };
  const reason = raw.reason === "blocked" || raw.reason === "pending" || raw.reason === "request_reused" ? raw.reason : "unavailable";
  return { ok: false, reason, ...snapshot(raw) };
}

export async function commitSearchUnit(rpc: Rpc, userId: string, requestId: string, results: number): Promise<QuotaSnapshot | null> {
  const { data, error } = await rpc("commit_search", { p_user: userId, p_request: requestId, p_results: Math.max(0, Math.trunc(results)) });
  return error || !data ? null : snapshot(data as RawQuota);
}

export async function releaseSearchUnit(rpc: Rpc, userId: string, requestId: string, code: string): Promise<QuotaSnapshot | null> {
  const { data, error } = await rpc("release_search", { p_user: userId, p_request: requestId, p_error: code.slice(0, 40) });
  return error || !data ? null : snapshot(data as RawQuota);
}

/** Data/hora de desbloqueio no fuso de Brasília (exibição; o cálculo é feito no banco em UTC). */
export function formatUnlockAt(unlockAt: string, timeZone = "America/Sao_Paulo"): string {
  const date = new Date(unlockAt);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} às ${get("hour")}:${get("minute")}`;
}

export function quotaBlockedMessage(result: Extract<ReserveResult, { ok: false }>): string {
  if (result.reason === "blocked") {
    const when = result.unlockAt ? formatUnlockAt(result.unlockAt) : "";
    return `Você usou as ${result.limit} pesquisas deste lote. Novas pesquisas serão liberadas em ${when} (horário de Brasília).`;
  }
  if (result.reason === "pending") return "Suas últimas pesquisas ainda estão sendo concluídas. Aguarde alguns segundos e tente novamente.";
  if (result.reason === "request_reused") return "Esta pesquisa já foi processada. Inicie uma nova pesquisa.";
  return "Não foi possível verificar o seu limite de pesquisas. Tente novamente em instantes.";
}
