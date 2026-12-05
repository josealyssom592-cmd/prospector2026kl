import { BRAZILIAN_STATES, type StateCode } from "@/data/brazil";
import { regionCities } from "@/data/geo";

/** Teto de cidades percorridas por uma pesquisa lógica de estado (limita o gasto no provedor). */
export const MAX_SEARCH_AREAS = 10;

const norm = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("pt-BR");

/**
 * Áreas percorridas em sequência por uma pesquisa:
 * - localidades explícitas do usuário (até MAX_SEARCH_AREAS), ou
 * - estado sem cidade: cidades planejadas daquele estado/região do país escolhido.
 * Retorna null quando a pesquisa é de uma área só (cidade informada, ou só o país).
 */
export function planSearchAreas(input: { country: string; state?: string | undefined; city?: string | undefined; locations?: readonly string[] | undefined }): string[] | null {
  const seen = new Set<string>();
  const unique = (list: readonly string[]) => list.map((v) => v.trim()).filter((v) => v && !seen.has(norm(v)) && seen.add(norm(v))).slice(0, MAX_SEARCH_AREAS);
  if (input.locations?.length) {
    const areas = unique(input.locations);
    return areas.length > 1 ? areas : null;
  }
  if (input.city?.trim() || !input.state?.trim()) return null;
  const areas = unique(regionCities(input.country, input.state.trim()));
  return areas.length ? areas : null;
}

/**
 * A empresa pertence ao estado pesquisado? Só filtra no Brasil, onde a sigla e o nome oficial do
 * estado são conhecidos; nos demais países os nomes de região do provedor variam e não há mapa
 * confiável (documentado em PRODUCTION-READINESS). Sem subdivisão informada, não descarta.
 */
export function belongsToState(country: string, state: string | undefined, subdivision: string | null | undefined): boolean {
  if (country !== "BR" || !state || !subdivision) return true;
  const code = state.trim().toUpperCase() as StateCode;
  const name = BRAZILIAN_STATES[code]?.name;
  if (!name) return true;
  const sub = norm(subdivision);
  return sub === norm(name) || sub === norm(code);
}
