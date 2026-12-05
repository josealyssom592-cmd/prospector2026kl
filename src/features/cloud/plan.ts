/**
 * Plano de sincronização: compara o último estado confirmado pelo banco com o
 * estado atual e gera só as inclusões/alterações/exclusões necessárias.
 * Também reaplica alterações locais sobre dados novos vindos da nuvem (rebase).
 */
import { establishmentKeys } from "@/features/prospector/establishment-identity";
import type { Activity, FollowUp, Lead, Sale, SavedSearch } from "@/types";
import { mergeLead } from "./merge";
import { stableStringify, type CloudData } from "./model";
import {
  activityRow,
  followUpRow,
  historyRows,
  leadRow,
  prefsRow,
  saleRow,
  savedSearchRow,
  type ActivityRow,
  type ContactedRow,
  type FollowUpRow,
  type HistoryRow,
  type LeadRow,
  type PrefsRow,
  type SaleRow,
  type SavedSearchRow,
} from "./rows";

type RowSet = {
  leads: Map<string, LeadRow>;
  history: Map<string, HistoryRow>;
  followUps: Map<string, FollowUpRow>;
  sales: Map<string, SaleRow>;
  savedSearches: Map<string, SavedSearchRow>;
  activities: Map<string, ActivityRow>;
  contacted: Map<string, ContactedRow>;
  prefs: PrefsRow;
};

export type SyncPlan = {
  deletes: {
    leads: string[];
    history: { leadId: string; id: string }[];
    followUps: string[];
    sales: string[];
    savedSearches: string[];
    activities: string[];
    contacted: string[];
  };
  upserts: {
    leads: LeadRow[];
    history: HistoryRow[];
    followUps: FollowUpRow[];
    sales: SaleRow[];
    savedSearches: SavedSearchRow[];
    activities: ActivityRow[];
    contacted: ContactedRow[];
    prefs: PrefsRow | null;
  };
};

export const SEP = "\u0001";
export type PlanTable = "leads" | "history" | "followUps" | "sales" | "savedSearches" | "activities" | "contacted" | "prefs";
/** Chave de um registro no plano (`tabela:chave`), usada para reter linhas recusadas. */
export const heldKey = (table: PlanTable, key: string) => `${table}:${key}`;
/** Versão retida de uma exclusão recusada. */
export const DELETE_MARK = "<delete>";
/**
 * Linhas recusadas pelo banco: chave → versão recusada (JSON da linha ou DELETE_MARK).
 * Só a MESMA versão fica fora do envio; uma nova edição do item tenta de novo.
 */
export type HeldRows = ReadonlyMap<string, string>;
const CONFLICT_NOTE = "— Anotação de um registro duplicado (mesclado automaticamente) —";

function byKey<T>(rows: T[], key: (row: T) => string) {
  const map = new Map<string, T>();
  for (const row of rows) map.set(key(row), row);
  return map;
}

export function toRowSet(userId: string, data: CloudData): RowSet {
  const leads = byKey(
    data.leads.map((lead) => leadRow(userId, lead)),
    (r) => r.id,
  );
  return {
    leads,
    history: byKey(
      data.leads.flatMap((lead) => historyRows(userId, lead)),
      (r) => `${r.lead_id}${SEP}${r.id}`,
    ),
    // Follow-up sem lead correspondente não pode ir ao banco (chave estrangeira).
    followUps: byKey(
      data.followUps.map((f) => followUpRow(userId, f)).filter((r): r is FollowUpRow => !!r && leads.has(r.lead_id)),
      (r) => r.id,
    ),
    sales: byKey(
      data.sales.map((s) => saleRow(userId, s)),
      (r) => r.id,
    ),
    savedSearches: byKey(
      data.savedSearches.map((s, i) => savedSearchRow(userId, s, i)),
      (r) => r.id,
    ),
    activities: byKey(
      data.activities.map((a, i) => activityRow(userId, a, i)),
      (r) => r.id,
    ),
    contacted: byKey(
      data.contacted.filter((f) => typeof f === "string" && f.length > 0 && f.length <= 1100).map((fingerprint) => ({ user_id: userId, fingerprint })),
      (r) => r.fingerprint,
    ),
    prefs: prefsRow(userId, data),
  };
}

function diff<T>(base: Map<string, T> | undefined, target: Map<string, T>, table: PlanTable, held?: HeldRows) {
  const upserts: T[] = [];
  const deletes: string[] = [];
  // Linhas retidas (recusadas pelo banco) ficam fora do envio até a próxima abertura.
  const version = (key: string) => held?.get(heldKey(table, key));
  for (const [key, row] of target) {
    if (version(key) === stableStringify(row)) continue;
    const previous = base?.get(key);
    if (previous === undefined || stableStringify(previous) !== stableStringify(row)) upserts.push(row);
  }
  if (base) for (const key of base.keys()) if (!target.has(key) && version(key) !== DELETE_MARK) deletes.push(key);
  return { upserts, deletes };
}

/** `base` nulo = banco vazio para esta conta. `held` = linhas retidas que não devem ser enviadas. */
export function planSync(userId: string, base: CloudData | null, target: CloudData, held?: HeldRows): SyncPlan {
  const from = base ? toRowSet(userId, base) : undefined;
  const to = toRowSet(userId, target);
  const leads = diff(from?.leads, to.leads, "leads", held);
  const removedLeads = new Set(leads.deletes);
  const history = diff(from?.history, to.history, "history", held);
  const followUps = diff(from?.followUps, to.followUps, "followUps", held);
  const sales = diff(from?.sales, to.sales, "sales", held);
  const savedSearches = diff(from?.savedSearches, to.savedSearches, "savedSearches", held);
  const activities = diff(from?.activities, to.activities, "activities", held);
  const contacted = diff(from?.contacted, to.contacted, "contacted", held);
  const prefsHeld = held?.get(heldKey("prefs", "")) === stableStringify(to.prefs);
  const prefsChanged = !prefsHeld && (!from || stableStringify(from.prefs) !== stableStringify(to.prefs));
  return {
    deletes: {
      leads: leads.deletes,
      // Histórico e follow-ups de um lead excluído saem em cascata no banco.
      history: history.deletes
        .map((key) => {
          const [leadId = "", id = ""] = key.split(SEP);
          return { leadId, id };
        })
        .filter((h) => !removedLeads.has(h.leadId)),
      followUps: followUps.deletes.filter((key) => !removedLeads.has(from?.followUps.get(key)?.lead_id ?? "")),
      sales: sales.deletes,
      savedSearches: savedSearches.deletes,
      activities: activities.deletes,
      contacted: contacted.deletes,
    },
    upserts: {
      leads: leads.upserts,
      history: history.upserts,
      followUps: followUps.upserts,
      sales: sales.upserts,
      savedSearches: savedSearches.upserts,
      activities: activities.upserts,
      contacted: contacted.upserts,
      prefs: prefsChanged ? to.prefs : null,
    },
  };
}

/** Versão atual de cada linha (para saber se uma linha retida mudou ou sumiu). */
export function rowVersions(userId: string, data: CloudData): Map<string, string> {
  const rows = toRowSet(userId, data);
  const out = new Map<string, string>();
  const add = <T,>(table: PlanTable, map: Map<string, T>) => {
    for (const [key, row] of map) out.set(heldKey(table, key), stableStringify(row));
  };
  add("leads", rows.leads);
  add("history", rows.history);
  add("followUps", rows.followUps);
  add("sales", rows.sales);
  add("savedSearches", rows.savedSearches);
  add("activities", rows.activities);
  add("contacted", rows.contacted);
  out.set(heldKey("prefs", ""), stableStringify(rows.prefs));
  return out;
}

export function planSize(plan: SyncPlan): number {
  const d = plan.deletes;
  const u = plan.upserts;
  return (
    d.leads.length + d.history.length + d.followUps.length + d.sales.length + d.savedSearches.length + d.activities.length + d.contacted.length +
    u.leads.length + u.history.length + u.followUps.length + u.sales.length + u.savedSearches.length + u.activities.length + u.contacted.length +
    (u.prefs ? 1 : 0)
  );
}

export const isEmptyPlan = (plan: SyncPlan) => planSize(plan) === 0;

// ---- Rebase: alterações locais (base → atual) aplicadas sobre a versão remota ----

function rebaseList<T>(remote: T[], base: T[], current: T[], key: (item: T) => string): T[] {
  const baseJson = new Map(base.map((item) => [key(item), stableStringify(item)]));
  const currentKeys = new Set(current.map(key));
  const changed = new Map(current.filter((item) => baseJson.get(key(item)) !== stableStringify(item)).map((item) => [key(item), item]));
  const deleted = new Set([...baseJson.keys()].filter((k) => !currentKeys.has(k)));
  const remoteKeys = new Set(remote.map(key));
  const kept = remote.filter((item) => !deleted.has(key(item))).map((item) => changed.get(key(item)) ?? item);
  const added = [...changed.values()].filter((item) => !remoteKeys.has(key(item)));
  return [...added, ...kept];
}

function rebaseRecord(remote: Record<string, string>, base: Record<string, string>, current: Record<string, string>) {
  const out = { ...remote };
  for (const key of new Set([...Object.keys(base), ...Object.keys(current)])) {
    if (base[key] === current[key]) continue;
    if (current[key] === undefined) delete out[key];
    else out[key] = current[key];
  }
  return out;
}

const pick = <T,>(remote: T, base: T, current: T) => (stableStringify(base) === stableStringify(current) ? remote : current);

/**
 * Junta dados novos da nuvem com o que mudou localmente desde a última sincronização.
 * Remoções só valem para itens que estavam na base e saíram do estado atual (do mesmo par).
 * Empresa salva aqui que já existe na conta com outro ID é mesclada no registro da conta
 * (anotações, histórico e follow-ups preservados), nunca duplicada nem descartada.
 */
export function rebase(remote: CloudData, base: CloudData, current: CloudData): CloudData {
  const rebased = rebaseList<Lead>(remote.leads, base.leads, current.leads, (l) => l.id);
  const remoteIds = new Set(remote.leads.map((l) => l.id));
  const owner = new Map<string, string>();
  for (const lead of rebased) if (remoteIds.has(lead.id)) for (const key of establishmentKeys(lead)) owner.set(key, lead.id);
  const byId = new Map(rebased.map((l) => [l.id, l]));
  const remap = new Map<string, string>();
  for (const lead of rebased) {
    if (remoteIds.has(lead.id)) continue;
    const target = establishmentKeys(lead)
      .map((key) => owner.get(key))
      .find((id): id is string => !!id && id !== lead.id);
    const kept = target ? byId.get(target) : undefined;
    if (!target || !kept) continue;
    byId.set(target, mergeLead(kept, lead, CONFLICT_NOTE));
    byId.delete(lead.id);
    remap.set(lead.id, target);
  }
  const leads = rebased.filter((l) => byId.has(l.id)).map((l) => byId.get(l.id)!);
  const leadIds = new Set(leads.map((l) => l.id));
  const relink = <T extends { leadId: string | null }>(item: T): T => {
    const target = item.leadId ? remap.get(item.leadId) : undefined;
    return target ? { ...item, leadId: target } : item;
  };
  return {
    leads,
    followUps: rebaseList<FollowUp>(remote.followUps, base.followUps, current.followUps, (f) => f.id)
      .map(relink)
      .filter((f) => leadIds.has(f.leadId)),
    activities: rebaseList<Activity>(remote.activities, base.activities, current.activities, (a) => a.id).slice(0, 20),
    savedSearches: rebaseList<SavedSearch>(remote.savedSearches, base.savedSearches, current.savedSearches, (s) => s.id),
    sales: rebaseList<Sale>(remote.sales, base.sales, current.sales, (s) => s.id).map(relink),
    monthlySalesGoal: pick(remote.monthlySalesGoal, base.monthlySalesGoal, current.monthlySalesGoal),
    profile: pick(remote.profile, base.profile, current.profile),
    emails: rebaseRecord(remote.emails, base.emails, current.emails),
    templates: pick(remote.templates, base.templates, current.templates),
    // Empresas abordadas: mesclagem de três vias como as demais listas. A união antiga
    // ("só cresce") ressuscitava marcas excluídas quando uma aba/refresh trazia um retrato
    // anterior à exclusão. Excluir um lead não remove a marca (isso é feito na loja, não aqui).
    contacted: [...new Set(rebaseList<string>(remote.contacted, base.contacted, current.contacted, (f) => f))],
  };
}
