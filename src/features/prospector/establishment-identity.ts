import type { Business } from "@/types";
import { phoneKey, type fingerprints } from "./contacted";
type Identity = Parameters<typeof fingerprints>[0];

/** Remove acentos e pontuação, preservando letras e números (o número da rua distingue filiais). */
export const norm=(value:string|null|undefined)=>(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");

/**
 * Identidades de um estabelecimento: ID da fonte e nome + endereço completo.
 * Telefone e site NÃO identificam sozinhos: redes compartilham central e domínio,
 * e unir por eles esconderia filiais diferentes.
 */
export function establishmentKeys(b: Identity) {
  const id=b.placeId||b.externalId||b.id;
  const keys=id?[`id:${id}`]:[];
  const name=norm(b.name),address=norm(b.address);
  if(name&&address) keys.push(`na:${name}|${address}`);
  return keys;
}
/** Já abordada por esta conta: ID, nome + endereço ou telefone completo com DDI (nunca só o domínio). */
export function isEstablishmentContacted(b: Identity, marks:Set<string>) {
  const tel=phoneKey(b.phone,b.country);
  return establishmentKeys(b).some(key=>marks.has(key)) || (!!tel && marks.has(tel));
}
export function sameEstablishment(a: Business,b: Business) { return establishmentKeys(a).some(key=>establishmentKeys(b).includes(key)); }

/** Conjunto com todas as identidades de uma lista (para checagens em lote). */
export function establishmentKeySet(list: readonly Identity[]) {
  const keys=new Set<string>();
  for(const item of list) for(const key of establishmentKeys(item)) keys.add(key);
  return keys;
}
export function hasEstablishment(keys: Set<string>, b: Identity) { return establishmentKeys(b).some(key=>keys.has(key)); }

/** Lead já salvo que representa a mesma empresa, se houver. */
export function findSavedDuplicate<T extends Identity>(leads: readonly T[], b: Identity): T | undefined {
  const keys=establishmentKeys(b);
  return leads.find(lead=>establishmentKeys(lead).some(key=>keys.includes(key)));
}

/**
 * Junta uma nova página de resultados aos já exibidos sem repetir empresas.
 * Compara pelas identidades do estabelecimento (ID da fonte ou nome + endereço
 * completo), não só pelo ID: a mesma empresa pode voltar em outra página com
 * outro ID, enquanto filiais com endereços diferentes continuam separadas.
 */
export function mergeResultPage<T extends Identity>(
  previous: readonly T[],
  page: readonly T[],
): { results: T[]; added: number; duplicates: number } {
  const keys = establishmentKeySet(previous);
  const results = [...previous];
  let duplicates = 0;
  for (const item of page) {
    if (hasEstablishment(keys, item)) {
      duplicates += 1;
      continue;
    }
    for (const key of establishmentKeys(item)) keys.add(key);
    results.push(item);
  }
  return { results, added: results.length - previous.length, duplicates };
}
