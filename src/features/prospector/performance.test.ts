import { describe, expect, it } from "vitest";
import { classifyHistory, computePerformance, customRange, historyTime, rangeFor } from "./performance";
import { dueFollowUpCount, followUpQueue, suggestNextFollowUp } from "./follow-up-queue";
import { todayISO } from "./store";
import type { FollowUp, Lead, Sale } from "@/types";

const t0 = new Date(2026, 11, 4, 10, 0).getTime();
const h = (ms: number, label: string) => ({ id: `${ms}-0.1`, date: "", label });
const lead = (history: ReturnType<typeof h>[], savedAt = new Date(t0).toISOString()) => ({ id: "l", savedAt, history }) as unknown as Lead;

describe("desempenho com eventos reais", () => {
  it("classifica eventos e não conta WhatsApp aberto como contato", () => {
    expect(classifyHistory("WhatsApp aberto (envio não confirmado)")).toBe("whatsapp");
    expect(classifyHistory("2ª mensagem copiada")).toBe("copied");
    expect(classifyHistory("Contato registrado (outro) — Marcado como contatado")).toBe("contact");
    expect(classifyHistory("Status alterado para respondeu")).toBe("reply");
    expect(classifyHistory("Follow-up concluído: retornar")).toBe("followup");
    expect(classifyHistory("Ligação iniciada (contato não confirmado)")).toBeNull();
  });

  it("calcula funil e taxas no período", () => {
    const leads = [
      lead([h(t0, "WhatsApp aberto (envio não confirmado)"), h(t0 + 1, "Contato registrado (outro) — Marcado como contatado"), h(t0 + 2, "Status alterado para respondeu")]),
      lead([h(t0, "Contato registrado (whatsapp)"), h(t0 - 40 * 86_400_000, "Contato registrado (outro)")]),
    ];
    const sales = [{ status: "fechada", saleDate: "2026-12-04", totalValue: 1500 }, { status: "cancelada", saleDate: "2026-12-04", totalValue: 900 }] as Sale[];
    const m = computePerformance(leads, sales, rangeFor("7d", new Date(t0 + 3600_000)));
    expect(m).toMatchObject({ leadsSaved: 2, whatsappOpened: 1, contactsConfirmed: 2, replies: 1, salesWon: 1, revenue: 1500, replyRate: 50, closeRate: 50 });
  });

  it("lê a data do histórico pelo id ou pelo texto e valida intervalo personalizado", () => {
    expect(historyTime({ id: "abc", date: "04/12/2026, 16:30" })).toBe(new Date(2026, 11, 4, 16, 30).getTime());
    expect(customRange("2026-12-05", "2026-12-01")).toBeNull();
    expect(customRange("2026-12-01", "2026-12-01")).not.toBeNull();
  });
});

describe("fila de follow-ups", () => {
  const f = (id: string, date: string, done = false, time = ""): FollowUp => ({ id, leadId: "l", date, time, label: id, done });
  it("separa hoje, próximos, atrasados e concluídos e conta lembretes", () => {
    const q = followUpQueue([f("a", "2026-12-04", false, "15:00"), f("b", "2026-12-04"), f("c", "2026-12-06"), f("d", "2026-12-01"), f("e", "2026-12-02", true)], "2026-12-04");
    expect(q.hoje.map((x) => x.id)).toEqual(["a", "b"]);
    expect(q.proximos.map((x) => x.id)).toEqual(["c"]);
    expect(q.atrasados.map((x) => x.id)).toEqual(["d"]);
    expect(q.concluidos.map((x) => x.id)).toEqual(["e"]);
    expect(dueFollowUpCount([f("a", "2026-12-04"), f("d", "2026-12-01"), f("c", "2026-12-06")], "2026-12-04")).toBe(2);
  });
  it("sugere o próximo passo sem criar e usa a data local", () => {
    expect(suggestNextFollowUp("2026-12-30").date).toBe("2027-01-02");
    expect(todayISO(new Date(2026, 11, 4, 23, 30))).toBe("2026-12-04");
  });
});
