import type { FollowUp } from "@/types";

export type QueueTab = "hoje" | "proximos" | "atrasados" | "concluidos";

const order = (a: FollowUp, b: FollowUp) => a.date.localeCompare(b.date) || (a.time || "99:99").localeCompare(b.time || "99:99");

/** Fila de follow-ups: hoje / próximos / atrasados / concluídos (datas locais AAAA-MM-DD). */
export function followUpQueue(followUps: readonly FollowUp[], today: string) {
  const pending = followUps.filter((f) => !f.done);
  return {
    hoje: pending.filter((f) => f.date === today).sort(order),
    proximos: pending.filter((f) => f.date > today).sort(order),
    atrasados: pending.filter((f) => f.date < today).sort(order),
    concluidos: followUps.filter((f) => f.done).sort((a, b) => order(b, a)),
  } satisfies Record<QueueTab, FollowUp[]>;
}

/** Lembretes no app: follow-ups de hoje e atrasados ainda abertos. */
export function dueFollowUpCount(followUps: readonly FollowUp[], today: string) {
  return followUps.filter((f) => !f.done && f.date <= today).length;
}

/** Sugestão (não criada automaticamente) do próximo passo após concluir um follow-up. */
export function suggestNextFollowUp(today: string, daysAhead = 3) {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const next = new Date(y, m - 1, d + daysAhead);
  const date = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
  return { date, label: "Novo contato de acompanhamento" };
}

export function formatDay(date: string) {
  return date.split("-").reverse().join("/");
}
