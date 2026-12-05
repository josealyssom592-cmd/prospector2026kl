import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Clock, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPhone, whatsappLink } from "@/features/prospector/format";
import { followUpQueue, formatDay, suggestNextFollowUp, type QueueTab } from "@/features/prospector/follow-up-queue";
import { todayISO, useProspector } from "@/features/prospector/store";
import { EmptyState, PageHeader, SourceNotice, StatusBadge, copyText } from "@/features/prospector/ui";
import type { FollowUp } from "@/types";

export const Route = createFileRoute("/follow-ups")({
  head: () => ({
    meta: [
      { title: "Follow-ups agendados | Prospector" },
      {
        name: "description",
        content: "Veja os retornos de hoje, próximos e atrasados, conclua follow-ups e agende o próximo passo.",
      },
      { property: "og:title", content: "Follow-ups agendados | Prospector" },
      { property: "og:description", content: "Fila de retornos: hoje, próximos, atrasados e concluídos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FollowUps,
});

const TABS: { id: QueueTab; label: string }[] = [
  { id: "hoje", label: "Hoje" },
  { id: "atrasados", label: "Atrasados" },
  { id: "proximos", label: "Próximos" },
  { id: "concluidos", label: "Concluídos" },
];

function FollowUps() {
  const { followUps, leads, completeFollowUp, createFollowUp, logHistory, openLead } = useProspector();
  const today = todayISO();
  const queue = useMemo(() => followUpQueue(followUps, today), [followUps, today]);
  const [tab, setTab] = useState<QueueTab>(() => (queue.hoje.length === 0 && queue.atrasados.length > 0 ? "atrasados" : "hoje"));
  const [next, setNext] = useState<{ leadId: string; name: string; date: string; time: string; label: string } | null>(null);
  const items = queue[tab];

  const complete = (f: FollowUp, leadName: string) => {
    completeFollowUp(f.id);
    const suggestion = suggestNextFollowUp(today);
    setNext({ leadId: f.leadId, name: leadName, date: suggestion.date, time: "", label: suggestion.label });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Follow-ups" subtitle="Sua fila de retornos: hoje, atrasados, próximos e concluídos." />

      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Fila de follow-ups">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}
          >
            {t.label} ({queue[t.id].length})
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title={tab === "concluidos" ? "Nenhum follow-up concluído" : "Nada nesta fila"}
          description={tab === "hoje" ? "Nenhum retorno para hoje. Abra um lead salvo para agendar um follow-up." : "Os follow-ups aparecem aqui conforme a data agendada."}
          action={
            <Button asChild size="sm">
              <Link to="/leads">Ver meus leads</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-2">
          {items.map((f) => {
            const lead = leads.find((l) => l.id === f.leadId);
            if (!lead) return null;
            const wa = whatsappLink(lead.phone, lead.country);
            return (
              <Card key={f.id} className="gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <button
                    type="button"
                    className="block max-w-full truncate text-left text-sm font-medium text-foreground hover:underline"
                    onClick={() => openLead(lead.id)}
                  >
                    {lead.name}
                  </button>
                  <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden />
                    {f.date === today ? "Hoje" : formatDay(f.date)}
                    {f.time ? ` às ${f.time}` : " · sem horário"}
                    {tab === "atrasados" ? <span className="font-semibold text-danger"> · atrasado</span> : null}
                    <span>· {f.label}</span>
                  </p>
                  <StatusBadge status={lead.status} className="mt-1" />
                </div>
                {tab === "concluidos" ? null : (
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:flex-wrap [&_button]:h-11 sm:[&_button]:h-8">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        logHistory(lead.id, "Telefone copiado para follow-up");
                        void copyText(formatPhone(lead.phone, lead.country), "Telefone copiado.");
                      }}
                    >
                      <Phone className="size-4" aria-hidden />
                      Ligar
                    </Button>
                    {wa ? (
                      <Button size="sm" variant="outline" onClick={() => logHistory(lead.id, "WhatsApp aberto para follow-up (envio não confirmado)")} asChild>
                        <a href={wa} target="_blank" rel="noreferrer">
                          <MessageCircle className="size-4" aria-hidden />
                          WhatsApp
                        </a>
                      </Button>
                    ) : null}
                    <Button size="sm" className="col-span-2 sm:col-span-1" onClick={() => complete(f, lead.name)}>
                      <Check className="size-4" aria-hidden />
                      Concluir
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!next} onOpenChange={(open) => !open && setNext(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Follow-up concluído</DialogTitle>
            <DialogDescription>Quer agendar o próximo passo com {next?.name}? Nada é criado sem a sua confirmação.</DialogDescription>
          </DialogHeader>
          {next ? (
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="next-label">Próxima tarefa</Label>
                <Input id="next-label" value={next.label} onChange={(e) => setNext({ ...next, label: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="next-date">Data</Label>
                  <Input id="next-date" type="date" min={today} value={next.date} onChange={(e) => setNext({ ...next, date: e.target.value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="next-time">Horário (opcional)</Label>
                  <Input id="next-time" type="time" value={next.time} onChange={(e) => setNext({ ...next, time: e.target.value })} />
                </div>
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setNext(null)}>
              Agora não
            </Button>
            <Button
              className="h-11"
              disabled={!next?.label.trim() || !next?.date}
              onClick={() => {
                if (next) createFollowUp(next.leadId, next.label.trim(), next.date, next.time);
                setNext(null);
              }}
            >
              Agendar próximo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SourceNotice />
    </div>
  );
}
