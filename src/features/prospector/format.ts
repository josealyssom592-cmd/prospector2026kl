import type { Business } from "@/types";
import { countryConfig, countryFlag, countryName, isProspectCountry } from "@/data/countries";

export const NAO_INFORMADO = "Não informado";
export const NAO_DISPONIVEL_FONTE = "Não disponível nesta fonte";

export function orNotInformed(value: string | null | undefined) {
  return value && value.trim() ? value : NAO_INFORMADO;
}

/** Retorna somente os dígitos de um telefone brasileiro plausível, ou null. */
export function normalizePhone(phone: string | null | undefined, country?: string | null): string | null {
  if (!phone) return null;
  if (country && country !== "BR" && isProspectCountry(country)) {
    const raw = phone.trim();
    const digits = raw.replace(/\D/g, "");
    if (raw.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? digits : null;
    const local = country === "IT" ? digits : digits.replace(/^0/, "");
    const callingCode = countryConfig(country).callingCode;
    if (!callingCode) return null; // destino sem DDI conhecido: só com telefone em formato +DDI
    const full = `${callingCode}${local}`;
    return full.length >= 8 && full.length <= 15 ? full : null;
  }
  const raw = String(phone);
  const first = raw.split(/[;,/]/)[0] ?? raw;
  let digits = first.replace(/\D/g, "");
  if (digits.startsWith("55") && digits.length >= 12) digits = digits.slice(2);
  if (digits.length === 10 || digits.length === 11) return digits;
  return null;
}

export function formatPhone(phone: string | null | undefined, country?: string | null) {
  if (!phone) return NAO_INFORMADO;
  if (country && country !== "BR") return phone;
  const digits = normalizePhone(phone);
  if (!digits) return orNotInformed(String(phone));
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  const half = rest.length === 9 ? 5 : 4;
  return `(${ddd}) ${rest.slice(0, half)}-${rest.slice(half)}`;
}

export function whatsappLink(phone: string | null | undefined, country?: string | null) {
  const digits = normalizePhone(phone, country);
  return digits ? `https://wa.me/${country && country !== "BR" ? "" : "55"}${digits}` : null;
}

export function whatsappLabel(phone: string | null | undefined, country?: string | null) {
  return normalizePhone(phone, country) ? "WhatsApp provável (não verificado)" : "WhatsApp não verificado";
}

export type SiteState = "encontrado" | "sem-informacao";

export function siteState(business: Business): SiteState {
  return business.website ? "encontrado" : "sem-informacao";
}

export function siteLabel(business: Business) {
  if (business.website) return "Site próprio encontrado";
  if (business.socialUrl) return "Sem site · só rede social";
  return "Sem site informado (a verificar)";
}


export function ratingLabel(business: Business) {
  if (business.rating === null || business.rating === undefined) return "Sem avaliações na fonte";
  const num = typeof business.rating === "number" ? business.rating : Number(business.rating);
  if (isNaN(num)) return "Sem avaliações na fonte";
  const reviews = typeof business.reviews === "number" && !isNaN(business.reviews) ? ` · ${business.reviews} avaliações` : "";
  return `★ ${num.toFixed(1)}${reviews}`;
}


export function fullAddress(business: Business) {
  // O endereço livre da fonte já costuma trazer CEP e cidade: não repetir o que já aparece.
  const seen = [business.address ?? ""];
  const fresh = (value: string | null | undefined) => {
    const v = value?.trim();
    if (!v) return null;
    const needle = v.toLocaleLowerCase("pt-BR");
    // Siglas curtas (ex.: "SP") só contam como repetidas se aparecerem como palavra inteira.
    const has = (s: string) => { const h = s.toLocaleLowerCase("pt-BR"); return needle.length < 4 ? h.split(/[^\p{L}\p{N}]+/u).includes(needle) : h.includes(needle); };
    if (seen.some(has)) return null;
    seen.push(v);
    return v;
  };
  const neighborhood = fresh(business.neighborhood);
  const place = [fresh(business.city), fresh(business.state)].filter(Boolean).join(" - ");
  const parts = [
    business.address,
    neighborhood,
    place,
    fresh(business.postalCode),
    business.country && business.country !== "BR" ? `${countryFlag(business.country)} ${countryName(business.country)}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : NAO_INFORMADO;
}

/** Cidade - estado e, fora do Brasil, bandeira + país (ex.: "Lisboa · 🇵🇹 Portugal"). */
export function leadLocation(business: Pick<Business, "city" | "state" | "country">) {
  const place = [business.city, business.state].filter(Boolean).join(" - ");
  const country = business.country && business.country !== "BR" ? `${countryFlag(business.country)} ${countryName(business.country)}` : "";
  return [place, country].filter(Boolean).join(" · ") || NAO_INFORMADO;
}
