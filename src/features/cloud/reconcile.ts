/**
 * Aplicação de dados do motor de sincronização na tela sem perder edições concorrentes.
 *
 * O motor calcula o resultado a partir de uma leitura (`basis`). Se a pessoa editou algo
 * depois dessa leitura (atualização do React ainda na fila), essas edições são reaplicadas
 * por cima do resultado, em vez de serem substituídas por ele.
 */
import type { CloudData } from "./model";
import { rebase } from "./plan";

const SLICES = [
  "leads",
  "followUps",
  "activities",
  "savedSearches",
  "sales",
  "monthlySalesGoal",
  "profile",
  "emails",
] as const;
export type CloudSlices = Pick<CloudData, (typeof SLICES)[number]>;

export function slicesOf(data: CloudSlices): CloudSlices {
  return {
    leads: data.leads,
    followUps: data.followUps,
    activities: data.activities,
    savedSearches: data.savedSearches,
    sales: data.sales,
    monthlySalesGoal: data.monthlySalesGoal,
    profile: data.profile,
    emails: data.emails,
  };
}

/** `latest` = estado mais recente da tela; `data` = resultado do motor; `basis` = leitura usada por ele. */
export function reconcileSlices(
  latest: CloudSlices,
  data: CloudData,
  basis: CloudData | null,
): CloudSlices {
  if (!basis || SLICES.every((key) => latest[key] === basis[key])) return slicesOf(data);
  return slicesOf(rebase(data, basis, { ...basis, ...slicesOf(latest) }));
}
