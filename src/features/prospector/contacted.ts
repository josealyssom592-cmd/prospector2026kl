import type { Business } from "@/types";
import { dataKey } from "@/features/auth/user-storage";
import { normalizePhone } from "./format";

/**
 * Registro permanente de empresas já abordadas. Só cresce: nada é apagado,
 * mesmo que o lead seja removido ou mude de status depois.
 */
const KEY = "prospector:contacted:v1";

function norm(v: string | null | undefined) {
  return (v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function domainOf(url: string | null | undefined) {
  if (!url) return "";
  try {
    const host = new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase();
    // Redes sociais não identificam a empresa pelo domínio.
    if (/(facebook|instagram|linktr|wa\.me|whatsapp|bio\.link|google|tiktok|youtube)/.test(host)) return "";
    return host;
  } catch {
    return "";
  }
}

/** Telefone completo normalizado com DDI (ex.: tel:+390272105356); null se não for possível normalizar. */
export function phoneKey(phone: string | null | undefined, country?: string | null) {
  const full = normalizePhone(phone, country ?? "BR");
  return full ? `tel:+${full}` : null;
}

/**
 * Identificadores registrados para não reabordar: ID da fonte, telefone completo com DDI e nome + endereço.
 * O domínio do site NÃO é usado (redes e franquias compartilham domínio).
 */
export function fingerprints(b: Pick<Business, "id" | "name" | "phone" | "address"> & { website?: string | null; country?: string | null; placeId?: string | null; externalId?: string | null }) {
  const out: string[] = [];
  const place = b.placeId || b.externalId || b.id;
  if (place) out.push(`id:${place}`);
  const tel = phoneKey(b.phone, b.country);
  if (tel) out.push(tel);
  const n = norm(b.name);
  const a = norm(b.address);
  if (n && a) out.push(`na:${n}|${a}`);
  return out;
}

let cache: Set<string> | null = null;
// O cache pertence à conta ativa: trocar de conta força nova leitura.
let cacheFor: string | null = null;
export function readContacted(): Set<string> {
  if (typeof window === "undefined") return new Set();
  const key = dataKey(KEY);
  if (cache && cacheFor === key) return cache;
  cacheFor = key;
  try {
    const arr = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    cache = new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : []);
  } catch {
    cache = new Set();
  }
  return cache;
}

const listeners = new Set<() => void>();

/** Avisa quando o registro muda (a sincronização em nuvem escuta este evento). */
export function subscribeContacted(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function persistContacted(set: Set<string>) {
  try {
    window.localStorage.setItem(dataKey(KEY), JSON.stringify([...set]));
  } catch {
    /* O registro continua em memória e na nuvem, quando ativa. */
  }
  listeners.forEach((l) => l());
}

export function registerContacted(businesses: Parameters<typeof fingerprints>[0][]) {
  const set = readContacted();
  let changed = false;
  for (const b of businesses) {
    for (const f of fingerprints(b)) {
      if (set.has(f)) continue;
      set.add(f);
      changed = true;
    }
  }
  if (changed) persistContacted(set);
}

/** Substitui o registro da conta ativa (dados carregados da nuvem). */
export function replaceContacted(list: readonly string[]) {
  if (typeof window === "undefined") return;
  cache = new Set(list);
  cacheFor = dataKey(KEY);
  persistContacted(cache);
}

export function isContacted(b: Parameters<typeof fingerprints>[0], set = readContacted()) {
  // Marcas antigas "site:" e "tel:<10 dígitos>" continuam guardadas, mas não identificam sozinhas.
  return fingerprints(b).some((f) => set.has(f));
}
