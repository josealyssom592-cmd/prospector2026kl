import { useSyncExternalStore } from "react";
import { countryConfig } from "@/data/countries";
import { Button } from "@/components/ui/button";
import type { ProspectCountry } from "@/types";
import { useRouterState } from "@tanstack/react-router";
import { useProspectingPreferences, useCountryPreference, setCountryPreference } from "./preferences";

export type MessageLang = "pt" | "pt-PT" | "es" | "fr" | "it" | "en";
/** "auto" = idioma segue o país de cada empresa (padrão). */
export type LangMode = MessageLang | "auto";
export const MESSAGE_LANGS: { key: LangMode; label: string }[] = [
  { key: "auto", label: "Automático (pelo país)" },
  { key: "pt", label: "Português (BR)" },
  { key: "pt-PT", label: "Português (PT)" },
  { key: "es", label: "Español (MX/ES pelo país)" },
  { key: "fr", label: "Français" },
  { key: "it", label: "Italiano" },
  { key: "en", label: "English (Ireland)" },
];
/** Idioma da abordagem para o país do estabelecimento (sem país = Brasil). */
export function langForCountry(country: string | null | undefined): MessageLang {
  const code = (country ?? "BR").toUpperCase();
  return code === "BR" ? "pt" : countryConfig(code).messageLang;
}
/** Idioma final de uma mensagem: escolha manual ou, no automático, o país da empresa. */
export function resolveLang(mode: LangMode, country: string | null | undefined): MessageLang {
  return mode === "auto" ? langForCountry(country) : mode;
}
const VALID = new Set<string>(MESSAGE_LANGS.map((l) => l.key));

const LANG_KEY = "prospector:message-lang:v2";
let lang: LangMode = "auto";
let loaded = false;
let version = 0;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  const l = window.localStorage.getItem(LANG_KEY);
  if (l && VALID.has(l)) lang = l as LangMode;
}

function emit() {
  version++;
  for (const fn of listeners) fn();
}

export function setMessageLang(l: LangMode) {
  load();
  lang = l;
  window.localStorage.setItem(LANG_KEY, l);
  emit();
}

function subscribe(fn: () => void) {
  load();
  listeners.add(fn);
  emit();
  return () => listeners.delete(fn);
}

/** Idioma atual das abordagens do modo rápido. */
export function useMessageLang() {
  useSyncExternalStore(subscribe, () => version, () => 0);
  return loaded ? lang : "auto";
}

export function LanguagePicker({ country }: { country?: ProspectCountry } = {}) {
  const legacyLang = useMessageLang();
  const preferences = useProspectingPreferences();
  const selectedCountry = country ?? preferences.country;
  const preference = useCountryPreference(selectedCountry);
  const legacy = useRouterState({ select: (state) => state.location.pathname === "/rapido" });
  const current = legacy ? legacyLang : preference.language;
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Idioma da abordagem">
      <span className="text-xs font-semibold text-muted-foreground">Idioma:</span>
      {MESSAGE_LANGS.map((l) => (
        <Button
          key={l.key}
          type="button"
          role="radio"
          aria-checked={current === l.key}
          onClick={() => legacy ? setMessageLang(l.key) : setCountryPreference(selectedCountry, { language: l.key })}
          className={
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
            (current === l.key
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border text-muted-foreground hover:text-foreground")
          }
        >
          {l.label}
        </Button>
      ))}
    </div>
  );
}
