/**
 * Conversão entre os objetos do app e as linhas das tabelas do Supabase.
 * Os limites espelham as restrições da migração 0008: um valor fora do limite
 * é ajustado aqui para nunca travar a sincronização.
 */
import { establishmentKeys } from "@/features/prospector/establishment-identity";
import type { TemplatesState } from "@/features/prospector/templates";
import type { Activity, Business, FollowUp, HistoryEntry, Lead, LeadStatus, Sale, SaleStatus, SavedSearch } from "@/types";
import type { CloudData } from "./model";

export type LeadRow = {
  user_id: string;
  id: string;
  status: LeadStatus;
  notes: string;
  saved_at: string;
  last_contact: string | null;
  next_follow_up: string | null;
  next_action: string | null;
  favorite: boolean;
  tags: string[];
  source_key: string | null;
  address_key: string | null;
  business: Record<string, unknown>;
};
export type HistoryRow = { user_id: string; lead_id: string; id: string; seq: number; label: string; occurred_at: string };
export type FollowUpRow = { user_id: string; id: string; lead_id: string; due_date: string; due_time: string; label: string; done: boolean };
export type SaleRow = {
  user_id: string;
  id: string;
  lead_id: string | null;
  client_name: string;
  service: string;
  total_value: number;
  received_value: number;
  sale_date: string;
  status: SaleStatus;
  notes: string;
  created_at: string;
  updated_at: string;
};
export type SavedSearchRow = { user_id: string; id: string; position: number; searched_at: string; payload: Record<string, unknown> };
export type ActivityRow = { user_id: string; id: string; position: number; label: string; lead_name: string; occurred_at: string };
export type ContactedRow = { user_id: string; fingerprint: string };
export type PrefsRow = {
  user_id: string;
  profile: { personalName: string; companyName: string; includeCompany?: boolean };
  monthly_sales_goal: number;
  manual_emails: Record<string, string>;
  message_templates: TemplatesState;
};

const LEAD_STATUSES: readonly LeadStatus[] = ["novo", "contatado", "respondeu", "interessado", "negociacao", "fechado", "perdido"];
const SALE_STATUSES: readonly SaleStatus[] = ["fechada", "pagamento_pendente", "cancelada"];
const CRM_KEYS = new Set(["status", "savedAt", "notes", "lastContact", "nextFollowUp", "history", "favorite", "tags", "nextAction"]);
const MAX_BUSINESS_JSON = 60_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^[0-2]\d:[0-5]\d$/;
const EPOCH = "1970-01-01T00:00:00.000Z";

const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max) : value);
const text = (value: unknown, max: number, fallback = "") => (typeof value === "string" ? clip(value, max) : fallback);
const optText = (value: unknown, max: number) => (typeof value === "string" && value ? clip(value, max) : null);
const amount = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(value, 0), 1e12) : 0);
const isoTime = (value: unknown) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : EPOCH);
const id = (value: unknown, max = 200) => clip(String(value ?? ""), max);

/** Identidades usadas pelo banco para impedir a mesma empresa duas vezes na carteira. */
export function leadIdentity(lead: Business) {
  const keys = establishmentKeys(lead);
  return {
    source_key: optText(keys.find((k) => k.startsWith("id:")), 500),
    address_key: optText(keys.find((k) => k.startsWith("na:")), 1000),
  };
}

/** Dados da empresa (sem os campos de CRM), reduzidos se ultrapassarem o limite do banco. */
export function businessOf(lead: Lead): Record<string, unknown> {
  const business: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(lead)) if (!CRM_KEYS.has(key) && value !== undefined) business[key] = value;
  for (const heavy of ["publicReviews", "description", "photoAttributions", "photoRefs", "scoreFactors"]) {
    if (JSON.stringify(business).length <= MAX_BUSINESS_JSON) break;
    delete business[heavy];
  }
  return business;
}

export function leadRow(userId: string, lead: Lead): LeadRow {
  return {
    user_id: userId,
    id: id(lead.id, 300),
    status: LEAD_STATUSES.includes(lead.status) ? lead.status : "novo",
    notes: text(lead.notes, 20_000),
    saved_at: text(lead.savedAt, 40),
    last_contact: optText(lead.lastContact, 40),
    next_follow_up: optText(lead.nextFollowUp, 40),
    next_action: optText(lead.nextAction, 500),
    favorite: lead.favorite === true,
    tags: (Array.isArray(lead.tags) ? lead.tags : []).filter((t) => typeof t === "string").slice(0, 30).map((t) => clip(t, 100)),
    ...leadIdentity(lead),
    business: businessOf(lead),
  };
}

/**
 * Histórico do lead (mais novo primeiro no app). `seq` conta a partir do mais antigo,
 * então registros existentes não mudam quando um novo entra no topo.
 */
export function historyRows(userId: string, lead: Lead): HistoryRow[] {
  const history = Array.isArray(lead.history) ? lead.history : [];
  const seen = new Set<string>();
  const rows: HistoryRow[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (!entry) continue;
    let key = id(entry.id) || `h${history.length - 1 - i}`;
    // IDs repetidos no mesmo lead (gravações no mesmo milissegundo) ganham sufixo estável.
    for (let n = 2; seen.has(key); n++) key = `${id(entry.id, 190)}~${n}`;
    seen.add(key);
    rows.push({
      user_id: userId,
      lead_id: id(lead.id, 300),
      id: key,
      seq: history.length - 1 - i,
      label: text(entry.label, 2000),
      occurred_at: text(entry.date, 40),
    });
  }
  return rows;
}

export function followUpRow(userId: string, followUp: FollowUp): FollowUpRow | null {
  if (typeof followUp.date !== "string" || !ISO_DATE.test(followUp.date)) return null;
  return {
    user_id: userId,
    id: id(followUp.id),
    lead_id: id(followUp.leadId, 300),
    due_date: followUp.date,
    due_time: typeof followUp.time === "string" && (followUp.time === "" || TIME.test(followUp.time)) ? followUp.time : "09:00",
    label: text(followUp.label, 500),
    done: followUp.done === true,
  };
}

export function saleRow(userId: string, sale: Sale): SaleRow {
  return {
    user_id: userId,
    id: id(sale.id),
    lead_id: optText(sale.leadId, 300),
    client_name: text(sale.clientName, 300),
    service: text(sale.service, 300),
    total_value: amount(sale.totalValue),
    received_value: amount(sale.receivedValue),
    sale_date: text(sale.saleDate, 40),
    status: SALE_STATUSES.includes(sale.status) ? sale.status : "fechada",
    notes: text(sale.notes, 5000),
    created_at: isoTime(sale.createdAt),
    updated_at: isoTime(sale.updatedAt),
  };
}

export function savedSearchRow(userId: string, search: SavedSearch, position: number): SavedSearchRow {
  const { id: searchId, at, ...payload } = search;
  return { user_id: userId, id: id(searchId), position, searched_at: text(at, 40), payload: { ...payload } };
}

export function activityRow(userId: string, activity: Activity, position: number): ActivityRow {
  return {
    user_id: userId,
    id: id(activity.id),
    position,
    label: text(activity.label, 500),
    lead_name: text(activity.lead, 300),
    occurred_at: text(activity.at, 40),
  };
}

export function prefsRow(userId: string, data: CloudData): PrefsRow {
  return {
    user_id: userId,
    profile: { personalName: text(data.profile.personalName, 200), companyName: text(data.profile.companyName, 200), ...(data.profile.includeCompany === true ? { includeCompany: true } : {}) },
    monthly_sales_goal: amount(data.monthlySalesGoal),
    manual_emails: Object.fromEntries(
      Object.entries(data.emails)
        .filter(([, v]) => typeof v === "string")
        .map(([k, v]) => [clip(k, 300), clip(v, 320)]),
    ),
    message_templates: { overrides: data.templates.overrides ?? {}, custom: data.templates.custom ?? [] },
  };
}

// ---- Leitura (linhas do banco → objetos do app) ----

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const str = (value: unknown) => (typeof value === "string" ? value : "");
const nullable = (value: unknown) => (typeof value === "string" && value ? value : null);

export function leadFromRow(row: Record<string, unknown>, history: Record<string, unknown>[]): Lead {
  const entries: HistoryEntry[] = [...history]
    .sort((a, b) => Number(b["seq"] ?? 0) - Number(a["seq"] ?? 0))
    .map((h) => ({ id: str(h["id"]), date: str(h["occurred_at"]), label: str(h["label"]) }));
  const business = record(row["business"]) as unknown as Business;
  const tags = Array.isArray(row["tags"]) ? row["tags"].filter((t): t is string => typeof t === "string") : [];
  const status = str(row["status"]) as LeadStatus;
  return {
    ...business,
    id: str(row["id"]),
    status: LEAD_STATUSES.includes(status) ? status : "novo",
    savedAt: str(row["saved_at"]),
    notes: str(row["notes"]),
    lastContact: nullable(row["last_contact"]),
    nextFollowUp: nullable(row["next_follow_up"]),
    history: entries,
    ...(row["favorite"] === true ? { favorite: true } : {}),
    ...(tags.length ? { tags } : {}),
    ...(nullable(row["next_action"]) ? { nextAction: nullable(row["next_action"]) } : {}),
  };
}

export function followUpFromRow(row: Record<string, unknown>): FollowUp {
  return {
    id: str(row["id"]),
    leadId: str(row["lead_id"]),
    date: str(row["due_date"]).slice(0, 10),
    time: typeof row["due_time"] === "string" ? row["due_time"] : "09:00",
    label: str(row["label"]),
    done: row["done"] === true,
  };
}

export function saleFromRow(row: Record<string, unknown>): Sale {
  const status = str(row["status"]) as SaleStatus;
  return {
    id: str(row["id"]),
    clientName: str(row["client_name"]),
    leadId: nullable(row["lead_id"]),
    service: str(row["service"]),
    totalValue: Number(row["total_value"] ?? 0) || 0,
    receivedValue: Number(row["received_value"] ?? 0) || 0,
    saleDate: str(row["sale_date"]),
    status: SALE_STATUSES.includes(status) ? status : "fechada",
    notes: str(row["notes"]),
    createdAt: str(row["created_at"]),
    updatedAt: str(row["updated_at"]),
  };
}

export function savedSearchFromRow(row: Record<string, unknown>): SavedSearch {
  return { ...(record(row["payload"]) as unknown as SavedSearch), id: str(row["id"]), at: str(row["searched_at"]) };
}

export function activityFromRow(row: Record<string, unknown>): Activity {
  return { id: str(row["id"]), label: str(row["label"]), lead: str(row["lead_name"]), at: str(row["occurred_at"]) };
}

export function prefsFromRow(row: Record<string, unknown> | null): Pick<CloudData, "profile" | "monthlySalesGoal" | "emails" | "templates"> {
  const profile = record(row?.["profile"]);
  const templates = record(row?.["message_templates"]);
  const emails = record(row?.["manual_emails"]);
  const goal = Number(row?.["monthly_sales_goal"] ?? 0);
  return {
    profile: { personalName: str(profile["personalName"]), companyName: str(profile["companyName"]), ...(profile["includeCompany"] === true ? { includeCompany: true } : {}) },
    monthlySalesGoal: Number.isFinite(goal) && goal >= 0 ? goal : 0,
    emails: Object.fromEntries(Object.entries(emails).filter((e): e is [string, string] => typeof e[1] === "string")),
    templates: {
      overrides: record(templates["overrides"]) as TemplatesState["overrides"],
      custom: Array.isArray(templates["custom"]) ? (templates["custom"] as TemplatesState["custom"]) : [],
    },
  };
}

/** Data em que o lead foi salvo, para ordenar a carteira (mais novo primeiro). */
export function savedAtValue(savedAt: string): number {
  const br = /^(\d{2})\/(\d{2})\/(\d{4})(?:,?\s*(\d{2}):(\d{2}))?/.exec(savedAt);
  if (br) return Date.UTC(Number(br[3]), Number(br[2]) - 1, Number(br[1]), Number(br[4] ?? 0), Number(br[5] ?? 0));
  const parsed = Date.parse(savedAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}
