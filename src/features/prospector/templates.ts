import { resolveLang, useMessageLang } from "./language";
import { useSyncExternalStore } from "react";
import type { Business } from "@/types";
import { buildMessages, buildSecondMessages, messageSender } from "./generators";
import { useRouterState } from "@tanstack/react-router";
import { buildLocalizedMessages, localLocaleFor } from "./local-templates";
import { useProspectingPreferences } from "./preferences";
import { countryPreference } from "./preference-model";
import { isProspectCountry } from "@/data/countries";
import { dataKey } from "@/features/auth/user-storage";

type SenderProfile = { personalName: string; companyName: string; includeCompany?: boolean };

export const BUILTIN_STYLES = [
  { key: "curta", label: "Curta" },
  { key: "natural", label: "Natural" },
  { key: "comercial", label: "Comercial" },
  { key: "curiosidade", label: "Desperta curiosidade" },
  { key: "direto", label: "Direto" },
] as const;
export type BuiltinKey = (typeof BUILTIN_STYLES)[number]["key"];

export type TemplateOverride = { title?: string; first?: string; second?: string };
export type CustomTemplate = { id: string; title: string; first: string; second: string };
export type TemplatesState = { overrides: Partial<Record<BuiltinKey, TemplateOverride>>; custom: CustomTemplate[] };

/** Variáveis aceitas nos textos editados — trocadas pelos dados reais de cada lead. */
export const TEMPLATE_VARIABLES = [
  { tag: "{empresa}", label: "Nome da empresa" },
  { tag: "{categoria}", label: "Categoria" },
  { tag: "{cidade}", label: "Cidade" },
  { tag: "{bairro}", label: "Bairro" },
  { tag: "{nota}", label: "Nota no Google" },
  { tag: "{avaliacoes}", label: "Nº de avaliações" },
  { tag: "{site}", label: "Situação do site" },
  { tag: "{meu_nome}", label: "Seu nome" },
  { tag: "{minha_empresa}", label: "Sua empresa" },
];

const KEY = "prospector:templates:v1";
const empty: TemplatesState = { overrides: {}, custom: [] };
let cache: TemplatesState | null = null;
// O cache pertence à conta ativa: trocar de conta força nova leitura.
let cacheFor: string | null = null;
const listeners = new Set<() => void>();

function read(): TemplatesState {
  if (typeof window === "undefined") return empty;
  const key = dataKey(KEY);
  if (cache && cacheFor === key) return cache;
  cacheFor = key;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "null");
    cache = {
      overrides: parsed?.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {},
      custom: Array.isArray(parsed?.custom) ? parsed.custom : [],
    };
  } catch {
    cache = empty;
  }
  return cache;
}

function write(next: TemplatesState) {
  cache = next;
  cacheFor = dataKey(KEY);
  try {
    window.localStorage.setItem(cacheFor, JSON.stringify(next));
  } catch {
    /* Mantém em memória; a nuvem, quando ativa, guarda a cópia oficial. */
  }
  listeners.forEach((l) => l());
}

/** Modelos da conta ativa (leitura síncrona para a sincronização em nuvem). */
export const readTemplates = (): TemplatesState => read();

/** Substitui os modelos da conta ativa (dados carregados da nuvem). */
export function replaceTemplates(next: TemplatesState) {
  if (typeof window === "undefined") return;
  write({ overrides: next.overrides ?? {}, custom: Array.isArray(next.custom) ? next.custom : [] });
}

export function subscribeTemplates(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Releitura após trocar a origem dos dados (local ↔ nuvem). */
export function refreshTemplates() {
  listeners.forEach((l) => l());
}

export function useTemplatesState() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => empty,
  );
}

export function saveOverride(key: BuiltinKey, override: TemplateOverride) {
  const s = read();
  write({ ...s, overrides: { ...s.overrides, [key]: override } });
}
export function restoreBuiltin(key: BuiltinKey) {
  const s = read();
  const overrides = { ...s.overrides };
  delete overrides[key];
  write({ ...s, overrides });
}
export function saveCustom(t: CustomTemplate) {
  const s = read();
  const exists = s.custom.some((c) => c.id === t.id);
  write({ ...s, custom: exists ? s.custom.map((c) => (c.id === t.id ? t : c)) : [...s.custom, t] });
}
export function deleteCustom(id: string) {
  const s = read();
  write({ ...s, custom: s.custom.filter((c) => c.id !== id) });
}

export function fillTemplate(text: string, b: Business, profile?: SenderProfile) {
  const values: Record<string, string> = {
    empresa: b.name.trim(),
    categoria: b.category?.trim() || "",
    cidade: b.city?.trim() || "",
    bairro: b.neighborhood?.trim() || "",
    nota: b.rating !== null && b.rating !== undefined ? b.rating.toFixed(1) : "",
    avaliacoes: b.reviews ? String(b.reviews) : "",
    site: b.website ? "tem site" : "sem site informado",
    meu_nome: profile?.personalName.trim() ?? "",
    minha_empresa: profile?.companyName.trim() ?? "",
  };
  return text.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
}

/** Lista de abordagens (padrão + personalizadas) e textos finais por lead, usados em toda a plataforma. */
export function useApproaches() {
  const legacy = useRouterState({ select: (state) => state.location.pathname === "/rapido" });
  const state = useTemplatesState();
  const legacyLang = useMessageLang();
  const preferences = useProspectingPreferences();
  const lang = legacy ? legacyLang : countryPreference(preferences, preferences.country).language;
  const languageFor = (b: Business) => resolveLang(countryPreference(preferences, b.country && isProspectCountry(b.country) ? b.country : "BR").language, b.country);
  const list = [
    ...BUILTIN_STYLES.map((s) => ({ key: s.key as string, label: state.overrides[s.key]?.title?.trim() || s.label })),
    ...state.custom.map((c) => ({ key: `custom:${c.id}`, label: c.title || "Modelo sem nome" })),
  ];
  const langOf = (b: Business) => (legacy ? resolveLang(lang, b.country) : languageFor(b));
  /** Texto final: modelo editado/personalizado como escrito; modelo padrão no idioma local revisado (sem IA). */
  const resolve = (key: string, b: Business, rawProfile: SenderProfile | undefined, step: 1 | 2) => {
    const profile = messageSender(rawProfile);
    if (key.startsWith("custom:")) {
      const c = state.custom.find((t) => `custom:${t.id}` === key);
      return c ? fillTemplate(step === 1 ? c.first : c.second, b, profile) : "";
    }
    const k = key as BuiltinKey;
    const o = state.overrides[k];
    const custom = step === 1 ? o?.first : o?.second;
    if (custom?.trim()) return fillTemplate(custom, b, profile);
    const locale = localLocaleFor(langOf(b), b.country);
    if (locale) {
      const localized = buildLocalizedMessages(locale, b, profile);
      return (step === 1 ? localized.first : localized.second)[k] ?? "";
    }
    return (step === 1 ? buildMessages(b, profile) : buildSecondMessages(b, profile))[k] ?? "";
  };
  const isUserText = (key: string) => {
    if (key.startsWith("custom:")) return true;
    const o = state.overrides[key as BuiltinKey];
    return !!(o?.first?.trim() || o?.second?.trim());
  };
  return {
    list,
    first: (key: string, b: Business, profile?: SenderProfile) => resolve(key, b, profile, 1),
    second: (key: string, b: Business, profile?: SenderProfile) => resolve(key, b, profile, 2),
    status: (key: string, b: Business, _profile?: SenderProfile) => ({
      pending: false,
      error: null,
      note: isUserText(key) && localLocaleFor(langOf(b), b.country) ? "Modelo personalizado: enviado exatamente como você escreveu, sem tradução." : null,
    }),
    lang,
  };
}
