import type { Rpc } from "./search-quota";

/**
 * Proteção das chamadas ao provedor (TomTom), compartilhada entre instâncias serverless:
 * - teto global por segundo e por dia no banco (reserve_provider_slots): cada chamada recebe um
 *   horário fixo em ordem de chegada (FIFO), válido entre instâncias; a pesquisa reserva de uma vez
 *   todas as chamadas de que precisa (admit), ou é recusada na hora sem gastar nenhuma;
 * - timeout por chamada;
 * - retry com backoff exponencial + jitter apenas para 429, 5xx e falhas de rede/timeout;
 * - circuit breaker no banco (report_provider_result): 5 falhas seguidas abrem por 30s.
 * Se o banco não responder, falha fechada: não chama o provedor sem controle de custo.
 */
export type GuardCode = "busy" | "daily" | "open";
export class ProviderGuardError extends Error {
  constructor(readonly code: GuardCode, message: string) {
    super(message);
    this.name = "ProviderGuardError";
  }
}

export type ProviderGuardOptions = {
  rpc: Rpc;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
  provider?: string;
  perSecond: number;
  perDay: number;
  /** Tempo máximo esperando vaga na janela global (fila). */
  maxQueueMs?: number;
  /** Novas tentativas após 429/5xx/rede (além da primeira). */
  retries?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
};

export function backoffDelay(attempt: number, random: () => number, retryAfterSeconds?: number | null): number {
  if (retryAfterSeconds && retryAfterSeconds > 0) return Math.min(retryAfterSeconds * 1000, 3000);
  return Math.min(300 * 2 ** attempt, 2000) + Math.floor(random() * 250);
}

const RETRYABLE = (status: number) => status === 429 || status >= 500;

export function createProviderGuard(options: ProviderGuardOptions) {
  const provider = options.provider ?? "tomtom";
  const doFetch = options.fetchImpl ?? ((url: string, init?: RequestInit) => fetch(url, init));
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const now = options.now ?? Date.now;
  const retries = options.retries ?? 2;
  // Espera máxima por um horário na fila global. Com 4 QPS e 2 chamadas por pesquisa, 12s
  // acomodam ~24 pesquisas chegando juntas; acima disso a recusa é imediata (sem gastar chamada).
  const maxQueueMs = Math.min(options.maxQueueMs ?? 12000, 30000);
  const timeoutMs = options.timeoutMs ?? 15000;
  const stats = { calls: 0, queuedWaits: 0, retries: 0, failures: 0 };

  /** Horários já reservados no banco para as próximas chamadas deste pedido (ms epoch). */
  const slots: number[] = [];

  async function reserve(count: number) {
    const { data, error } = await options.rpc("reserve_provider_slots", {
      p_provider: provider,
      p_count: count,
      p_per_second: options.perSecond,
      p_per_day: options.perDay,
      p_max_wait_ms: maxQueueMs,
    });
    if (error) throw new ProviderGuardError("busy", "Não foi possível verificar a capacidade de pesquisa. Tente novamente em instantes.");
    const r = (data ?? {}) as { status?: string; first_wait_ms?: number; interval_ms?: number };
    if (r.status === "open") throw new ProviderGuardError("open", "A fonte de dados está instável no momento. Tente novamente em alguns segundos.");
    if (r.status === "daily") throw new ProviderGuardError("daily", "A capacidade diária de pesquisas da plataforma foi atingida. Tente novamente mais tarde.");
    if (r.status !== "ok") throw new ProviderGuardError("busy", "Muitas pesquisas ao mesmo tempo na plataforma. Tente novamente em alguns segundos.");
    const start = now() + Math.max(0, r.first_wait_ms ?? 0);
    const step = Math.max(0, r.interval_ms ?? 0);
    for (let i = 0; i < count; i += 1) slots.push(start + i * step);
  }

  /** Reserva de uma vez as chamadas que a pesquisa vai precisar (tudo ou nada). */
  async function admit(count: number) {
    if (slots.length >= count) return;
    await reserve(Math.min(5, Math.max(1, count - slots.length)));
  }

  async function acquire() {
    if (!slots.length) await reserve(1);
    const at = slots.shift()!;
    const wait = at - now();
    if (wait > 0) {
      stats.queuedWaits += 1;
      await sleep(wait);
    }
  }

  async function report(ok: boolean) {
    // Falha ao registrar saúde não deve derrubar a pesquisa.
    try { await options.rpc("report_provider_result", { p_provider: provider, p_ok: ok }); } catch { /* ignorado */ }
  }

  /** Chamada protegida; devolve a última resposta (inclusive 4xx/5xx) para o chamador tratar. */
  async function guardedFetch(url: string): Promise<Response> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      await acquire();
      stats.calls += 1;
      try {
        const response = await doFetch(url, { signal: AbortSignal.timeout(timeoutMs) });
        if (!RETRYABLE(response.status)) {
          if (response.ok) await report(true);
          return response;
        }
        stats.failures += 1;
        // 429 indica cota/limite do provedor, não indisponibilidade: não abre o circuito.
        if (response.status >= 500) await report(false);
        if (attempt === retries) return response;
        const retryAfter = Number(response.headers.get("retry-after"));
        stats.retries += 1;
        await sleep(backoffDelay(attempt, random, Number.isFinite(retryAfter) ? retryAfter : null));
      } catch (error) {
        if (error instanceof ProviderGuardError) throw error;
        stats.failures += 1;
        lastError = error;
        await report(false);
        if (attempt === retries) throw error;
        stats.retries += 1;
        await sleep(backoffDelay(attempt, random));
      }
    }
    throw lastError ?? new Error("provider_failed");
  }

  return { fetch: guardedFetch, admit, stats };
}

/** Configuração do teto global lida do ambiente do servidor (sem segredos). */
export function providerLimitsFromEnv(env: Record<string, string | undefined>) {
  const num = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
  };
  // TomTom Search: QPS padrão 5 nas contas Freemium/PAYG; margem de 1. Teto diário conservador
  // abaixo das 2.500 chamadas não-tile/dia gratuitas (confirmar no painel MyTomTom).
  return { perSecond: num(env["TOMTOM_MAX_QPS"], 4), perDay: num(env["TOMTOM_DAILY_CAP"], 2000), maxQueueMs: num(env["TOMTOM_MAX_QUEUE_MS"], 12000) };
}
