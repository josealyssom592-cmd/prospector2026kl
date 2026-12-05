import type { ProspectCountry } from "@/types";

export type MessageLang = "pt" | "pt-PT" | "es" | "fr" | "it" | "en";
type CountryConfig = { name: string; localName: string; locale: string; messageLang: MessageLang; currency: string; prep: string; divisions: readonly string[]; addressFormat: string; callingCode: string };
export const COUNTRY_CONFIG: Record<ProspectCountry, CountryConfig> = {
  BR: { name: "Brasil", localName: "Brasil", locale: "pt-BR", messageLang: "pt", currency: "BRL", prep: "em", divisions: ["Estado brasileiro", "Cidade, bairro ou região"], addressFormat: "logradouro, número, bairro, cidade - UF, CEP", callingCode: "55" },
  US: { name: "Estados Unidos", localName: "United States", locale: "en-US", messageLang: "en", currency: "USD", prep: "in", divisions: ["Estado", "Condado", "Cidade"], addressFormat: "street, city, state ZIP", callingCode: "1" },
  PT: { name: "Portugal", localName: "Portugal", locale: "pt-PT", messageLang: "pt-PT", currency: "EUR", prep: "em", divisions: ["Distrito", "Município", "Freguesia", "Cidade/localidade"], addressFormat: "rua, número, código postal, localidade", callingCode: "351" },
  ES: { name: "Espanha", localName: "España", locale: "es-ES", messageLang: "es", currency: "EUR", prep: "en", divisions: ["Comunidade autónoma", "Província", "Município", "Cidade"], addressFormat: "calle, número, código postal, municipio, provincia", callingCode: "34" },
  FR: { name: "França", localName: "France", locale: "fr-FR", messageLang: "fr", currency: "EUR", prep: "à", divisions: ["Região", "Departamento", "Comuna", "Cidade"], addressFormat: "numéro, rue, code postal, commune", callingCode: "33" },
  IT: { name: "Itália", localName: "Italia", locale: "it-IT", messageLang: "it", currency: "EUR", prep: "a", divisions: ["Região", "Província", "Município (Comune)", "Cidade"], addressFormat: "via, numero, CAP, comune, provincia", callingCode: "39" },
  GB: { name: "Reino Unido", localName: "United Kingdom", locale: "en-GB", messageLang: "en", currency: "GBP", prep: "in", divisions: ["Country", "County", "City or town"], addressFormat: "street, city, postcode", callingCode: "44" },
  CA: { name: "Canadá", localName: "Canada", locale: "en-CA", messageLang: "en", currency: "CAD", prep: "in", divisions: ["Province", "City or town"], addressFormat: "street, city, province, postal code", callingCode: "1" },
  IE: { name: "Irlanda", localName: "Ireland", locale: "en-IE", messageLang: "en", currency: "EUR", prep: "in", divisions: ["Condado", "Cidade"], addressFormat: "street, town, county, Eircode", callingCode: "353" },
  MX: { name: "México", localName: "México", locale: "es-MX", messageLang: "es", currency: "MXN", prep: "en", divisions: ["Estado", "Cidade ou município"], addressFormat: "calle, número, colonia, código postal, municipio, estado", callingCode: "52" },
  JP: { name: "Japão", localName: "日本", locale: "ja-JP", messageLang: "en", currency: "JPY", prep: "in", divisions: ["Prefecture", "City or ward"], addressFormat: "prefecture, city, ward, street", callingCode: "81" },
};

/**
 * Destinos de prospecção permitidos (decisão do proprietário, 2026-12-04): somente estes 7.
 * A interface é sempre pt-BR; o país define countrySet, idioma e geolocalização da TomTom.
 * Os demais países do COUNTRY_CONFIG existem só para exibir leads antigos.
 */
export const SEARCH_COUNTRIES = ["BR", "PT", "IE", "FR", "IT", "MX", "ES"] as const;
export type SearchCountry = (typeof SEARCH_COUNTRIES)[number];
export function isSearchCountry(value: unknown): value is SearchCountry {
  return typeof value === "string" && (SEARCH_COUNTRIES as readonly string[]).includes(value);
}
const ALL = new Set<string>(Object.keys(COUNTRY_CONFIG));

export function isProspectCountry(value: string): value is ProspectCountry {
  return ALL.has(value);
}

let regionNames: Intl.DisplayNames | null | undefined;
/** Nome do país em português (ex.: "Alemanha"); o código, se o Intl não souber. */
export function countryName(code: string): string {
  const featured = (COUNTRY_CONFIG as Record<string, CountryConfig>)[code];
  if (featured) return featured.name;
  if (regionNames === undefined) {
    try { regionNames = new Intl.DisplayNames(["pt-BR"], { type: "region" }); } catch { regionNames = null; }
  }
  return regionNames?.of(code) ?? code;
}

/** Bandeira por indicadores regionais Unicode. */
export function countryFlag(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "🏳️";
}

export function countryConfig(code: string): CountryConfig {
  const featured = (COUNTRY_CONFIG as Record<string, CountryConfig>)[code];
  if (featured) return featured;
  const name = countryName(code);
  return { name, localName: name, locale: "en-US", messageLang: "en", currency: "", prep: "in", divisions: ["Estado, província ou região", "Cidade"], addressFormat: "", callingCode: "" };
}

/** Idioma da resposta TomTom (tags oficiais suportadas) por destino; inglês nos demais. */
const TOMTOM_LANGUAGES: Record<string, string> = { BR: "pt-BR", PT: "pt-PT", IE: "en-GB", FR: "fr-FR", IT: "it-IT", MX: "es-419", ES: "es-ES", US: "en-US", GB: "en-GB", CA: "en-US", JP: "ja-JP" };
export function tomTomLanguage(code: string | undefined): string {
  return (code && TOMTOM_LANGUAGES[code.toUpperCase()]) || "en-US";
}
/**
 * Nomes em português de cidades grandes nos destinos → nome local reconhecido pela TomTom.
 * Ex.: "Cidade do México" era geocodificada em Tlaxcala; "Ciudad de México" acerta o centro.
 */
const PT_CITY_EXONYMS: Record<string, Record<string, string>> = {
  MX: { "cidade do mexico": "Ciudad de México", "monterrei": "Monterrey", "merida": "Mérida", "cancun": "Cancún", "leao": "León" },
  IE: { "dublim": "Dublin" },
  FR: { "marselha": "Marseille", "liao": "Lyon", "lion": "Lyon", "estrasburgo": "Strasbourg", "bordeus": "Bordeaux", "tolosa": "Toulouse", "lila": "Lille" },
  IT: { "milao": "Milano", "napoles": "Napoli", "turim": "Torino", "florenca": "Firenze", "veneza": "Venezia", "genova": "Genova", "bolonha": "Bologna", "palermo": "Palermo", "verona": "Verona", "pisa": "Pisa" },
  ES: { "sevilha": "Sevilla", "saragoca": "Zaragoza", "corunha": "A Coruña", "malaga": "Málaga", "cordova": "Córdoba", "valencia": "Valencia" },
  PT: {},
  BR: {},
};
const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
export function localCityName(country: string, city: string | undefined): string | undefined {
  if (!city) return city;
  return PT_CITY_EXONYMS[country]?.[plain(city)] ?? city;
}
