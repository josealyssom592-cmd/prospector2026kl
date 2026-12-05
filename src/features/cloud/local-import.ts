/**
 * Importação opcional e única dos dados guardados neste navegador para a conta.
 * Nada é importado sem confirmação e os dados locais originais nunca são apagados.
 */
import { scopedKey } from "@/features/auth/user-storage";
import { establishmentKeys } from "@/features/prospector/establishment-identity";
import { parsePersisted } from "@/features/prospector/persisted";
import type { TemplatesState } from "@/features/prospector/templates";
import type { FollowUp, Lead } from "@/types";
import { mergeLead } from "./merge";
import { emptyCloudData, shortHash, stableStringify, type CloudData } from "./model";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const LOCAL_KEYS = ["prospector:v1", "prospector:contacted:v1", "prospector:templates:v1"] as const;
const RECORD_KEY = "prospector:cloud-import:v1";
const IMPORT_NOTE = "— Anotação importada deste navegador —";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type LocalDataset = { data: CloudData; hash: string };
export type ImportRecord = { hash: string; state: "imported" | "dismissed"; at: string };
export type ImportPreview = {
  newLeads: number;
  mergedLeads: number;
  leadsWithNotes: number;
  historyEntries: number;
  followUps: number;
  skippedFollowUps: number;
  sales: number;
  savedSearches: number;
  contacted: number;
  templates: boolean;
  profile: boolean;
  goal: boolean;
  emails: number;
};

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Dados locais da conta ativa (chaves por usuário, sem o sufixo de cache da nuvem). */
export function readLocalDataset(storage: StorageLike, userId: string): LocalDataset | null {
  const raws = LOCAL_KEYS.map((key) => storage.getItem(scopedKey(key, userId)));
  if (raws.every((raw) => raw === null)) return null;
  const persisted = parsePersisted(raws[0] ?? null);
  const contacted = parseJson(raws[1] ?? null);
  const templates = parseJson(raws[2] ?? null) as Partial<TemplatesState> | null;
  const data: CloudData = {
    ...emptyCloudData(),
    leads: persisted.leads.filter((l) => l && typeof l.id === "string" && l.id),
    followUps: persisted.followUps,
    activities: persisted.activities,
    savedSearches: persisted.savedSearches,
    sales: persisted.sales,
    monthlySalesGoal: persisted.monthlySalesGoal,
    profile: persisted.profile,
    emails: persisted.emails,
    contacted: Array.isArray(contacted) ? contacted.filter((f): f is string => typeof f === "string") : [],
    templates: {
      overrides: templates?.overrides && typeof templates.overrides === "object" ? templates.overrides : {},
      custom: Array.isArray(templates?.custom) ? templates.custom : [],
    },
  };
  return { data, hash: shortHash(raws.map((raw) => raw ?? "").join("\u0001")) };
}

/** Dados da conta contidos num backup (chaves lógicas), no mesmo formato da importação local. */
export function datasetFromEntries(entries: Readonly<Record<string, string>>, userId: string): LocalDataset | null {
  const physical = new Map<string, string>();
  for (const key of LOCAL_KEYS) {
    const raw = entries[key];
    if (raw !== undefined) physical.set(scopedKey(key, userId), raw);
  }
  return readLocalDataset({ getItem: (key) => physical.get(key) ?? null, setItem: () => {} }, userId);
}

const recordKey = (userId: string) => `${RECORD_KEY}:user:${userId}`;

export function readImportRecord(storage: StorageLike, userId: string): ImportRecord | null {
  const parsed = parseJson(storage.getItem(recordKey(userId))) as ImportRecord | null;
  return parsed && typeof parsed.hash === "string" && (parsed.state === "imported" || parsed.state === "dismissed") ? parsed : null;
}

export function writeImportRecord(storage: StorageLike, userId: string, hash: string, state: ImportRecord["state"]) {
  try {
    storage.setItem(recordKey(userId), JSON.stringify({ hash, state, at: new Date().toISOString() }));
  } catch {
    /* Sem o registro, a oferta volta a aparecer; a importação é idempotente. */
  }
}

/** Calcula o resultado da importação (prévia) sem alterar nada. */
export function planImport(cloud: CloudData, local: CloudData): { merged: CloudData; preview: ImportPreview } {
  const preview: ImportPreview = {
    newLeads: 0,
    mergedLeads: 0,
    leadsWithNotes: 0,
    historyEntries: 0,
    followUps: 0,
    skippedFollowUps: 0,
    sales: 0,
    savedSearches: 0,
    contacted: 0,
    templates: false,
    profile: false,
    goal: false,
    emails: 0,
  };
  const leads = [...cloud.leads];
  const byKey = new Map<string, number>();
  const index = (lead: Lead, at: number) => {
    byKey.set(`rec:${lead.id}`, at);
    for (const key of establishmentKeys(lead)) byKey.set(key, at);
  };
  leads.forEach(index);
  const remap = new Map<string, string>();
  const added: Lead[] = [];
  for (const raw of local.leads) {
    const lead: Lead = { ...raw, history: Array.isArray(raw.history) ? raw.history : [], notes: raw.notes ?? "" };
    const at = [`rec:${lead.id}`, ...establishmentKeys(lead)].map((k) => byKey.get(k)).find((i) => i !== undefined);
    const target = at === undefined ? undefined : at >= 0 ? leads[at] : added[-at - 1];
    if (target) {
      const merged = mergeLead(target, lead, IMPORT_NOTE);
      if (stableStringify(merged) !== stableStringify(target)) {
        preview.mergedLeads++;
        preview.historyEntries += merged.history.length - target.history.length;
        if (merged.notes !== target.notes) preview.leadsWithNotes++;
      }
      if (at! >= 0) leads[at!] = merged;
      else added[-at! - 1] = merged;
      remap.set(lead.id, target.id);
      continue;
    }
    added.push(lead);
    index(lead, -added.length);
    remap.set(lead.id, lead.id);
    preview.newLeads++;
    preview.historyEntries += lead.history.length;
    if (lead.notes.trim()) preview.leadsWithNotes++;
  }
  const allLeads = [...added, ...leads];
  const leadIds = new Set(allLeads.map((l) => l.id));

  const followIds = new Set(cloud.followUps.map((f) => f.id));
  const followUps: FollowUp[] = [...cloud.followUps];
  for (const f of local.followUps) {
    if (!f || followIds.has(f.id)) continue;
    const leadId = remap.get(f.leadId);
    if (!leadId || !leadIds.has(leadId) || typeof f.date !== "string" || !ISO_DATE.test(f.date)) {
      preview.skippedFollowUps++;
      continue;
    }
    followIds.add(f.id);
    followUps.push({ ...f, leadId });
    preview.followUps++;
  }

  const saleIds = new Set(cloud.sales.map((s) => s.id));
  const newSales = local.sales.filter((s) => s && !saleIds.has(s.id)).map((s) => ({ ...s, leadId: s.leadId ? (remap.get(s.leadId) ?? s.leadId) : null }));
  preview.sales = newSales.length;

  const searchIds = new Set(cloud.savedSearches.map((s) => s.id));
  const newSearches = local.savedSearches.filter((s) => s && !searchIds.has(s.id));
  preview.savedSearches = newSearches.length;

  const contacted = new Set(cloud.contacted);
  const newMarks = local.contacted.filter((f) => !contacted.has(f));
  preview.contacted = new Set(newMarks).size;

  const cloudHasTemplates = Object.keys(cloud.templates.overrides).length > 0 || cloud.templates.custom.length > 0;
  const customIds = new Set(cloud.templates.custom.map((c) => c.id));
  const templates: TemplatesState = cloudHasTemplates
    ? { overrides: { ...local.templates.overrides, ...cloud.templates.overrides }, custom: [...cloud.templates.custom, ...local.templates.custom.filter((c) => !customIds.has(c.id))] }
    : local.templates;
  preview.templates = stableStringify(templates) !== stableStringify(cloud.templates);

  const profile = {
    personalName: cloud.profile.personalName || local.profile.personalName,
    companyName: cloud.profile.companyName || local.profile.companyName,
  };
  preview.profile = stableStringify(profile) !== stableStringify(cloud.profile);
  const monthlySalesGoal = cloud.monthlySalesGoal > 0 ? cloud.monthlySalesGoal : local.monthlySalesGoal;
  preview.goal = monthlySalesGoal !== cloud.monthlySalesGoal;
  const emails = { ...local.emails, ...cloud.emails };
  preview.emails = Object.keys(emails).length - Object.keys(cloud.emails).length;

  return {
    merged: {
      leads: allLeads,
      followUps,
      // Atividades recentes não são importadas: são um resumo efêmero do painel.
      activities: cloud.activities,
      savedSearches: [...cloud.savedSearches, ...newSearches],
      sales: [...newSales, ...cloud.sales],
      monthlySalesGoal,
      profile,
      emails,
      templates,
      contacted: [...contacted, ...new Set(newMarks)],
    },
    preview,
  };
}

/** Há algo a acrescentar à conta? */
export function hasImportableChanges(preview: ImportPreview): boolean {
  return (
    preview.newLeads + preview.mergedLeads + preview.followUps + preview.sales + preview.savedSearches + preview.contacted + preview.emails > 0 ||
    preview.templates ||
    preview.profile ||
    preview.goal
  );
}
