/**
 * Acesso às tabelas da Fase 1 com a chave pública do Supabase e a sessão do usuário.
 * A autorização acontece no banco (RLS: user_id = auth.uid()); o filtro por user_id
 * aqui é só defesa adicional e não substitui as políticas.
 */
import { savedAtValue } from "./rows";
import { activityFromRow, followUpFromRow, leadFromRow, prefsFromRow, saleFromRow, savedSearchFromRow } from "./rows";
import type { CloudData } from "./model";
import { stableStringify } from "./model";
import { DELETE_MARK, heldKey, SEP, type PlanTable, type SyncPlan } from "./plan";

type Result = { data: unknown; error: unknown; status?: number };
/** Subconjunto do construtor de consultas do supabase-js usado aqui (facilita testes). */
export interface CloudQuery extends PromiseLike<Result> {
  select(columns?: string): CloudQuery;
  eq(column: string, value: unknown): CloudQuery;
  in(column: string, values: readonly unknown[]): CloudQuery;
  order(column: string, options?: { ascending?: boolean }): CloudQuery;
  range(from: number, to: number): CloudQuery;
  upsert(rows: unknown, options?: { onConflict?: string; ignoreDuplicates?: boolean }): CloudQuery;
  delete(): CloudQuery;
  maybeSingle(): CloudQuery;
}
export interface CloudClient {
  from(table: string): CloudQuery;
}

/**
 * Transitórias (repetir): network, auth (sessão renovável), rate (429), server (5xx).
 * De linha (isolar a linha): conflict, rejected, too-large (413 de uma linha só).
 * Permanentes (poucas tentativas, depois ação da pessoa): forbidden (403), invalid (PGRST1xx/4xx), unknown.
 */
export type CloudErrorKind =
  | "schema"
  | "network"
  | "auth"
  | "rate"
  | "server"
  | "conflict"
  | "rejected"
  | "too-large"
  | "forbidden"
  | "invalid"
  | "unknown";
export class CloudError extends Error {
  constructor(
    readonly kind: CloudErrorKind,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = "CloudError";
  }
}

/** A sessão que iniciou a tarefa acabou (saída da conta, troca de usuário ou tela fechada). */
export class SyncCancelled extends Error {
  constructor() {
    super("Sincronização cancelada: a sessão mudou.");
    this.name = "SyncCancelled";
  }
}

/** Verificação chamada antes e depois de cada requisição; lança SyncCancelled se a sessão mudou. */
export type Guard = () => void;
const noGuard: Guard = () => {};

/** Classifica falhas do PostgREST/rede sem expor detalhes técnicos ao usuário. */
export function classifyCloudError(error: unknown): CloudError {
  if (error instanceof CloudError) return error;
  const e = (error ?? {}) as { code?: unknown; message?: unknown; status?: unknown; name?: unknown };
  const code = typeof e.code === "string" ? e.code : null;
  const message = typeof e.message === "string" ? e.message : "";
  const status = typeof e.status === "number" ? e.status : null;
  if (code === "PGRST205" || code === "PGRST204" || code === "42P01" || code === "42703" || /schema cache|does not exist/i.test(message))
    return new CloudError("schema", code, "Banco ainda não atualizado para a sincronização em nuvem.");
  // Sessão expirada/ausente: a requisição cai no papel anônimo, sem permissão nas tabelas.
  // Não é um problema do dado e nunca deve descartar alterações.
  // Papel anônimo responde 401; com sessão válida "permission denied" vem com 403 (sem GRANT).
  if (
    status === 401 ||
    code === "PGRST301" ||
    code === "PGRST302" ||
    code === "PGRST303" ||
    /jwt/i.test(message) ||
    (code === "42501" && /permission denied/i.test(message) && status !== 403)
  )
    return new CloudError("auth", code, "Sessão expirada.");
  if (code === "23505") return new CloudError("conflict", code, "Esta empresa já está na sua carteira.");
  if (status === 413 || code === "PGRST413" || /too large/i.test(message))
    return new CloudError("too-large", code ?? "413", "Envio grande demais.");
  // Violação de RLS numa linha, valor fora do domínio ou restrição: problema daquela linha.
  if ((code === "42501" && /row-level security/i.test(message)) || (code && /^(22|23)/.test(code)))
    return new CloudError("rejected", code, "O banco recusou uma alteração.");
  if (status === 429) return new CloudError("rate", code, "Muitas requisições; tentando de novo em instantes.");
  if ((status !== null && status >= 500) || (code && /^(08|53|57)/.test(code)))
    return new CloudError("server", code, "Falha temporária do servidor.");
  if (
    e.name === "TypeError" ||
    e.name === "AbortError" ||
    status === 0 ||
    /fetch|network|failed to|timeout/i.test(message)
  )
    return new CloudError("network", code, "Sem conexão com o servidor.");
  if (status === 403 || code === "42501") return new CloudError("forbidden", code, "Sem permissão para salvar.");
  if ((code && /^PGRST1/.test(code)) || (status !== null && status >= 400))
    return new CloudError("invalid", code ?? String(status), "O servidor recusou a requisição.");
  return new CloudError("unknown", code, "Falha desconhecida ao salvar.");
}

const PAGE = 1000;
const CHUNK = 200;

async function run(query: PromiseLike<Result>, guard: Guard): Promise<unknown> {
  // O construtor do supabase-js só envia a requisição no await: nada sai após o cancelamento.
  guard();
  let result: Result;
  try {
    result = await query;
  } catch (error) {
    if (error instanceof SyncCancelled) throw error;
    throw classifyCloudError(error);
  }
  guard();
  if (result.error) throw classifyCloudError({ ...(result.error as object), status: result.status });
  return result.data;
}

/** Lê todas as linhas da conta, em páginas (o PostgREST limita cada resposta). */
async function fetchAll(client: CloudClient, table: string, userId: string, order: [string, boolean][], guard: Guard) {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = client.from(table).select("*").eq("user_id", userId);
    for (const [column, ascending] of order) query = query.order(column, { ascending });
    const page = (await run(query.range(from, from + PAGE - 1), guard)) as Record<string, unknown>[] | null;
    rows.push(...(page ?? []));
    if (!page || page.length < PAGE) return rows;
  }
}

export async function fetchCloudData(client: CloudClient, userId: string, guard: Guard = noGuard): Promise<CloudData> {
  const [leadRows, historyRows, followUpRows, saleRows, searchRows, activityRows, contactedRows, prefs] = await Promise.all([
    fetchAll(client, "prospector_leads", userId, [["created_at", false], ["id", true]], guard),
    fetchAll(client, "prospector_lead_history", userId, [["lead_id", true], ["seq", false]], guard),
    fetchAll(client, "prospector_follow_ups", userId, [["created_at", true], ["id", true]], guard),
    fetchAll(client, "prospector_sales", userId, [["created_at", false], ["id", true]], guard),
    fetchAll(client, "prospector_saved_searches", userId, [["position", true]], guard),
    fetchAll(client, "prospector_activities", userId, [["position", true]], guard),
    fetchAll(client, "prospector_contacted_marks", userId, [["fingerprint", true]], guard),
    run(
      client
        .from("prospecting_preferences")
        .select("profile,monthly_sales_goal,manual_emails,message_templates")
        .eq("user_id", userId)
        .maybeSingle(),
      guard,
    ),
  ]);
  const historyByLead = new Map<string, Record<string, unknown>[]>();
  for (const row of historyRows) {
    const leadId = String(row["lead_id"] ?? "");
    historyByLead.set(leadId, [...(historyByLead.get(leadId) ?? []), row]);
  }
  const leads = leadRows
    .map((row, index) => ({ lead: leadFromRow(row, historyByLead.get(String(row["id"])) ?? []), index }))
    // Mais novo primeiro, pela data em que foi salvo; empate mantém a ordem do banco.
    .sort((a, b) => savedAtValue(b.lead.savedAt) - savedAtValue(a.lead.savedAt) || a.index - b.index)
    .map(({ lead }) => lead);
  return {
    leads,
    followUps: followUpRows.map(followUpFromRow),
    sales: saleRows.map(saleFromRow),
    savedSearches: searchRows.map(savedSearchFromRow),
    activities: activityRows.map(activityFromRow),
    contacted: contactedRows.map((r) => String(r["fingerprint"] ?? "")).filter(Boolean),
    ...prefsFromRow((prefs as Record<string, unknown> | null) ?? null),
  };
}

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Linha que o banco recusou (conflito ou valor inválido), isolada das demais. */
export type FailedRow = { key: string; version: string; kind: "conflict" | "rejected"; code: string | null };
export type ApplyResult = { failed: FailedRow[] };

const rowLevel = (error: CloudError) =>
  error.kind === "conflict" || error.kind === "rejected" || error.kind === "too-large";

/**
 * Executa uma operação em lote; se o banco recusar o lote por causa de uma linha,
 * repete item a item para que só a linha problemática fique de fora.
 * Falhas de rede, sessão ou banco desatualizado interrompem tudo (nada é descartado).
 */
async function isolate<T>(
  items: T[],
  size: number,
  table: PlanTable,
  keyOf: (item: T) => string,
  versionOf: (item: T) => string,
  send: (part: T[]) => PromiseLike<Result>,
  guard: Guard,
  failed: FailedRow[],
) {
  for (const part of chunks(items, size)) {
    try {
      await run(send(part), guard);
    } catch (error) {
      if (error instanceof SyncCancelled) throw error;
      const failure = classifyCloudError(error);
      if (!rowLevel(failure)) throw failure;
      if (part.length === 1) {
        const item = part[0]!;
        const kind = failure.kind === "conflict" ? "conflict" : "rejected";
        failed.push({ key: heldKey(table, keyOf(item)), version: versionOf(item), kind, code: failure.code });
        continue;
      }
      // Envio grande demais: metades menores; recusa de linha: uma a uma.
      const next = failure.kind === "too-large" ? Math.ceil(part.length / 2) : 1;
      await isolate(part, next, table, keyOf, versionOf, send, guard, failed);
    }
  }
}

/**
 * Aplica o plano. Exclusões vêm primeiro (uma empresa removida e salva de novo não
 * colide com a restrição de unicidade). Operações são idempotentes: repetir após
 * uma falha parcial é seguro. Linhas recusadas voltam em `failed`; as demais são gravadas.
 */
export async function applyPlan(client: CloudClient, userId: string, plan: SyncPlan, guard: Guard = noGuard): Promise<ApplyResult> {
  const d = plan.deletes;
  const u = plan.upserts;
  const failed: FailedRow[] = [];
  const del = (table: string, planTable: PlanTable, column: string, ids: string[]) =>
    isolate(ids, 100, planTable, (id) => id, () => DELETE_MARK, (part) => client.from(table).delete().eq("user_id", userId).in(column, part), guard, failed);
  const put = <T extends Record<string, unknown>>(
    table: string,
    planTable: PlanTable,
    rows: T[],
    onConflict: string,
    keyOf: (row: T) => string,
    ignoreDuplicates = false,
  ) => isolate(rows, CHUNK, planTable, keyOf, stableStringify, (part) => client.from(table).upsert(part, { onConflict, ignoreDuplicates }), guard, failed);

  await del("prospector_follow_ups", "followUps", "id", d.followUps);
  const historyByLead = new Map<string, string[]>();
  for (const h of d.history) historyByLead.set(h.leadId, [...(historyByLead.get(h.leadId) ?? []), h.id]);
  for (const [leadId, ids] of historyByLead)
    await isolate(
      ids,
      100,
      "history",
      (id) => `${leadId}${SEP}${id}`,
      () => DELETE_MARK,
      (part) => client.from("prospector_lead_history").delete().eq("user_id", userId).eq("lead_id", leadId).in("id", part),
      guard,
      failed,
    );
  await del("prospector_activities", "activities", "id", d.activities);
  await del("prospector_saved_searches", "savedSearches", "id", d.savedSearches);
  await del("prospector_sales", "sales", "id", d.sales);
  await del("prospector_contacted_marks", "contacted", "fingerprint", d.contacted);
  await del("prospector_leads", "leads", "id", d.leads);

  await put("prospector_leads", "leads", u.leads, "user_id,id", (r) => r.id);
  await put("prospector_lead_history", "history", u.history, "user_id,lead_id,id", (r) => `${r.lead_id}${SEP}${r.id}`);
  await put("prospector_follow_ups", "followUps", u.followUps, "user_id,id", (r) => r.id);
  await put("prospector_sales", "sales", u.sales, "user_id,id", (r) => r.id);
  await put("prospector_saved_searches", "savedSearches", u.savedSearches, "user_id,id", (r) => r.id);
  await put("prospector_activities", "activities", u.activities, "user_id,id", (r) => r.id);
  await put("prospector_contacted_marks", "contacted", u.contacted, "user_id,fingerprint", (r) => r.fingerprint, true);
  if (u.prefs) await put("prospecting_preferences", "prefs", [u.prefs], "user_id", () => "");
  return { failed };
}
