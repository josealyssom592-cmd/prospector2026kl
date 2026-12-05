import type { Lead, LeadStatus } from "@/types";

/**
 * Junta dois registros do mesmo estabelecimento sem perder nada: anotações,
 * histórico, etiquetas e a etapa comercial mais avançada. `cloud` é o registro
 * que permanece (o da conta); `local` é o que seria duplicado.
 */
const STAGE_ORDER: LeadStatus[] = [
  "novo",
  "contatado",
  "respondeu",
  "interessado",
  "negociacao",
  "fechado",
  "perdido",
];

export function mergeLead(cloud: Lead, local: Lead, noteLabel: string): Lead {
  const ids = new Set(cloud.history.map((h) => h.id));
  const extraHistory = (local.history ?? []).filter((h) => h && !ids.has(h.id));
  const localNotes = (local.notes ?? "").trim();
  const cloudNotes = (cloud.notes ?? "").trim();
  const notes =
    !localNotes || cloudNotes.includes(localNotes)
      ? cloud.notes
      : cloudNotes
        ? `${cloud.notes}\n\n${noteLabel}\n${local.notes}`
        : local.notes;
  // "Perdido" não substitui um andamento existente; caso contrário vale a etapa mais avançada.
  const status =
    cloud.status === "novo" ||
    (local.status !== "perdido" &&
      STAGE_ORDER.indexOf(local.status) > STAGE_ORDER.indexOf(cloud.status) &&
      cloud.status !== "perdido")
      ? local.status
      : cloud.status;
  const tags = [...new Set([...(cloud.tags ?? []), ...(local.tags ?? [])])];
  return {
    ...cloud,
    status,
    notes,
    lastContact: cloud.lastContact ?? local.lastContact ?? null,
    nextFollowUp: cloud.nextFollowUp ?? local.nextFollowUp ?? null,
    history: [...cloud.history, ...extraHistory],
    ...(cloud.favorite || local.favorite ? { favorite: true } : {}),
    ...(tags.length ? { tags } : {}),
    ...(cloud.nextAction || local.nextAction
      ? { nextAction: cloud.nextAction ?? local.nextAction ?? null }
      : {}),
  };
}
