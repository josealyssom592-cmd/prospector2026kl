import type { HistoryEntry, Lead, Sale } from "@/types";

/**
 * Desempenho privado da conta, calculado só com eventos reais do CRM (histórico dos leads salvos e vendas).
 * Definições:
 * - WhatsApp aberto: o app abriu a conversa; NÃO prova que a mensagem foi enviada.
 * - Mensagem copiada: texto copiado para a área de transferência.
 * - Contato confirmado: você marcou "Marcar como contatado" / registrou o contato.
 * - Respostas: leads movidos para "Respondeu".
 * - Follow-up concluído: follow-up marcado como concluído.
 * - Venda ganha: venda registrada (não cancelada) com data no período.
 * - Taxa de resposta = respostas ÷ contatos confirmados; taxa de fechamento = vendas ganhas ÷ contatos confirmados.
 * Limitação: eventos de leads removidos deixam de ser contados (o histórico é apagado com o lead).
 */
export type PerformanceRange = { start: number; end: number };
export type PerformanceMetrics = {
  leadsSaved: number;
  whatsappOpened: number;
  messagesCopied: number;
  contactsConfirmed: number;
  replies: number;
  followUpsDone: number;
  salesWon: number;
  revenue: number;
  replyRate: number | null;
  closeRate: number | null;
};

export type EventKind = "whatsapp" | "copied" | "contact" | "reply" | "followup";

export function classifyHistory(label: string): EventKind | null {
  const l = label.toLocaleLowerCase("pt-BR");
  if (l.startsWith("whatsapp aberto")) return "whatsapp";
  if (l.includes("mensagem copiada")) return "copied";
  if (l.startsWith("contato registrado")) return "contact";
  if (l === "status alterado para respondeu") return "reply";
  if (l.startsWith("follow-up concluído")) return "followup";
  return null;
}

/** Instante do evento: prefixo em ms do id gerado pelo app; senão a data "dd/mm/aaaa, hh:mm". */
export function historyTime(entry: Pick<HistoryEntry, "id" | "date">): number | null {
  const fromId = Number(entry.id.split("-")[0]);
  if (Number.isFinite(fromId) && fromId > 1_500_000_000_000 && fromId < 4_000_000_000_000) return fromId;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:,?\s+(\d{2}):(\d{2}))?/.exec(entry.date ?? "");
  if (!m) return null;
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0)).getTime();
}

const inRange = (t: number | null, r: PerformanceRange) => t !== null && t >= r.start && t < r.end;

export function computePerformance(leads: readonly Lead[], sales: readonly Sale[], range: PerformanceRange): PerformanceMetrics {
  const counts: Record<EventKind, number> = { whatsapp: 0, copied: 0, contact: 0, reply: 0, followup: 0 };
  let leadsSaved = 0;
  for (const lead of leads) {
    if (inRange(Date.parse(lead.savedAt), range)) leadsSaved += 1;
    for (const entry of lead.history ?? []) {
      const kind = classifyHistory(entry.label);
      if (kind && inRange(historyTime(entry), range)) counts[kind] += 1;
    }
  }
  const won = sales.filter((s) => s.status !== "cancelada" && inRange(new Date(`${s.saleDate}T00:00:00`).getTime(), range));
  const rate = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return {
    leadsSaved,
    whatsappOpened: counts.whatsapp,
    messagesCopied: counts.copied,
    contactsConfirmed: counts.contact,
    replies: counts.reply,
    followUpsDone: counts.followup,
    salesWon: won.length,
    revenue: won.reduce((sum, s) => sum + s.totalValue, 0),
    replyRate: rate(counts.reply, counts.contact),
    closeRate: rate(won.length, counts.contact),
  };
}

export const PERIODS = [
  { id: "hoje", label: "Hoje", days: 0 },
  { id: "7d", label: "7 dias", days: 7 },
  { id: "30d", label: "30 dias", days: 30 },
  { id: "90d", label: "90 dias", days: 90 },
] as const;

/** Intervalo local: "hoje" começa à meia-noite do aparelho; N dias inclui hoje. */
export function rangeFor(period: (typeof PERIODS)[number]["id"], now = new Date()): PerformanceRange {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = PERIODS.find((p) => p.id === period)?.days ?? 0;
  return { start: days === 0 ? midnight : midnight - (days - 1) * 86_400_000, end: now.getTime() + 1 };
}

export function customRange(startDate: string, endDate: string): PerformanceRange | null {
  const s = /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? new Date(`${startDate}T00:00:00`).getTime() : NaN;
  const e = /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? new Date(`${endDate}T00:00:00`).getTime() + 86_400_000 : NaN;
  return Number.isFinite(s) && Number.isFinite(e) && s < e ? { start: s, end: e } : null;
}
