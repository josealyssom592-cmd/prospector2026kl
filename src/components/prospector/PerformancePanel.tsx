import { useMemo, useState } from "react";
import { Info, Pause, Pencil, Play, Plus, Square, Target, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { computePerformance, customRange, PERIODS, rangeFor, type PerformanceMetrics, type PerformanceRange } from "@/features/prospector/performance";
import { useProspector } from "@/features/prospector/store";
import { useUserState, type Goal, type GoalMetric } from "@/features/prospector/user-state";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const CARDS: { key: keyof PerformanceMetrics; label: string; hint: string }[] = [
  { key: "leadsSaved", label: "Leads salvos", hint: "Empresas salvas na sua carteira." },
  { key: "whatsappOpened", label: "WhatsApp aberto", hint: "Conversas abertas pelo app. Não confirma que a mensagem foi enviada." },
  { key: "messagesCopied", label: "Mensagens copiadas", hint: "Abordagens copiadas para enviar." },
  { key: "contactsConfirmed", label: "Contatos confirmados", hint: "Empresas que você marcou como contatadas." },
  { key: "replies", label: "Respostas", hint: "Leads movidos para “Respondeu”." },
  { key: "followUpsDone", label: "Follow-ups concluídos", hint: "Retornos marcados como concluídos." },
  { key: "salesWon", label: "Vendas ganhas", hint: "Vendas registradas (não canceladas) no período." },
];

export const GOAL_METRICS: { value: GoalMetric; label: string }[] = [
  { value: "contactsConfirmed", label: "Contatos confirmados" },
  { value: "leadsSaved", label: "Leads salvos" },
  { value: "replies", label: "Respostas" },
  { value: "followUpsDone", label: "Follow-ups concluídos" },
  { value: "salesWon", label: "Vendas ganhas" },
];

/** Desempenho privado da conta, com filtros de período e definições claras. */
export function PerformancePanel() {
  const { leads, sales } = useProspector();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"] | "custom">("7d");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const range: PerformanceRange | null = period === "custom" ? customRange(start, end) : rangeFor(period);
  const m = useMemo(() => (range ? computePerformance(leads, sales, range) : null), [leads, sales, range?.start, range?.end]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card className="gap-4 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Desempenho</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Seu funil de abordagem</h2>
          <p className="text-sm text-muted-foreground">Somente os seus dados. Abrir o WhatsApp não conta como contato.</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Período do desempenho">
          {[...PERIODS, { id: "custom" as const, label: "Personalizado" }].map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={period === p.id} onClick={() => setPeriod(p.id)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${period === p.id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {period === "custom" ? (
        <div className="grid grid-cols-2 gap-2 sm:w-96">
          <Input type="date" aria-label="Início" value={start} onChange={(e) => setStart(e.target.value)} />
          <Input type="date" aria-label="Fim" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      ) : null}
      {!m ? (
        <p className="text-sm text-muted-foreground">Escolha uma data inicial e uma final válidas.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {CARDS.map((c) => (
              <div key={c.key} className="rounded-xl border border-border p-3" title={c.hint}>
                <p className="text-[11px] font-medium leading-tight text-muted-foreground">{c.label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{m[c.key] as number}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span>Taxa de resposta: <b>{m.replyRate === null ? "—" : `${m.replyRate}%`}</b></span>
            <span>Taxa de fechamento: <b>{m.closeRate === null ? "—" : `${m.closeRate}%`}</b></span>
            <span>Valor vendido: <b>{money.format(m.revenue)}</b></span>
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="flex cursor-pointer items-center gap-1"><Info className="size-3.5" aria-hidden />Como cada número é calculado</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {CARDS.map((c) => <li key={c.key}><b>{c.label}:</b> {c.hint}</li>)}
              <li><b>Taxa de resposta:</b> respostas ÷ contatos confirmados. <b>Taxa de fechamento:</b> vendas ganhas ÷ contatos confirmados.</li>
              <li>Eventos de leads removidos deixam de ser contados.</li>
            </ul>
          </details>
        </>
      )}
    </Card>
  );
}

function goalRange(goal: Goal, now = new Date()): PerformanceRange {
  if (goal.period === "mes") return { start: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), end: now.getTime() + 1 };
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return { start: monday.getTime(), end: now.getTime() + 1 };
}

const EMPTY: Goal = { id: "", title: "", metric: "contactsConfirmed", target: 20, period: "semana", status: "ativa", createdAt: "" };

/** Metas pessoais com progresso calculado dos eventos reais do CRM. */
export function GoalsPanel() {
  const { leads, sales } = useProspector();
  const { loaded, goals, saveGoals, error } = useUserState();
  const [editing, setEditing] = useState<Goal | null>(null);
  const visible = goals.filter((g) => g.status !== "encerrada");
  const ended = goals.filter((g) => g.status === "encerrada");
  const update = (id: string, patch: Partial<Goal>) => void saveGoals(goals.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const submit = () => {
    if (!editing) return;
    const goal: Goal = { ...editing, title: editing.title.trim() || (GOAL_METRICS.find((x) => x.value === editing.metric)?.label ?? "Meta"), target: Math.max(1, Math.trunc(editing.target) || 1) };
    void saveGoals(goal.id ? goals.map((g) => (g.id === goal.id ? goal : g)) : [...goals, { ...goal, id: crypto.randomUUID(), createdAt: new Date().toISOString() }]);
    setEditing(null);
  };
  return (
    <Card className="gap-4 p-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Metas pessoais</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Seu ritmo da semana e do mês</h2>
        </div>
        <Button size="sm" onClick={() => setEditing({ ...EMPTY })} disabled={!loaded}><Plus className="size-4" aria-hidden />Nova meta</Button>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {!loaded ? <p className="text-sm text-muted-foreground">Carregando metas…</p> : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">Crie uma meta (ex.: 20 contatos confirmados por semana). O progresso vem das suas ações reais no CRM.</p>
      ) : (
        <ul className="space-y-3">
          {visible.map((g) => {
            const value = computePerformance(leads, sales, goalRange(g))[g.metric];
            const pct = Math.min(100, Math.round((value / g.target) * 100));
            return (
              <li key={g.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-medium"><Target className="size-4 text-primary" aria-hidden />{g.title}{g.status === "pausada" ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">pausada</span> : null}</p>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" className="size-9" aria-label="Editar meta" onClick={() => setEditing(g)}><Pencil className="size-4" /></Button>
                    {g.status === "ativa" ? (
                      <Button size="icon" variant="ghost" className="size-9" aria-label="Pausar meta" onClick={() => update(g.id, { status: "pausada" })}><Pause className="size-4" /></Button>
                    ) : (
                      <Button size="icon" variant="ghost" className="size-9" aria-label="Retomar meta" onClick={() => update(g.id, { status: "ativa" })}><Play className="size-4" /></Button>
                    )}
                    <Button size="icon" variant="ghost" className="size-9" aria-label="Encerrar meta" onClick={() => update(g.id, { status: "encerrada" })}><Square className="size-4" /></Button>
                  </div>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-primary/10" aria-hidden><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                <p className="mt-1 text-xs text-muted-foreground">{value} de {g.target} {g.period === "semana" ? "nesta semana" : "neste mês"} ({pct}%)</p>
              </li>
            );
          })}
        </ul>
      )}
      {ended.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">Metas encerradas ({ended.length})</summary>
          <ul className="mt-2 space-y-1">
            {ended.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-2">
                <span>{g.title} — alvo {g.target}/{g.period}</span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => update(g.id, { status: "ativa" })}>Reativar</Button>
                  <Button size="icon" variant="ghost" className="size-8" aria-label="Excluir meta" onClick={() => void saveGoals(goals.filter((x) => x.id !== g.id))}><Trash2 className="size-4" /></Button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Editar meta" : "Nova meta"}</DialogTitle>
            <DialogDescription>O progresso é calculado com as suas ações registradas no CRM.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <div className="grid gap-3">
              <div className="grid gap-1.5"><Label htmlFor="goal-title">Nome (opcional)</Label><Input id="goal-title" maxLength={80} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></div>
              <div className="grid gap-1.5">
                <Label htmlFor="goal-metric">Indicador</Label>
                <select id="goal-metric" className="h-10 rounded-md border border-input bg-transparent px-3 text-sm" value={editing.metric} onChange={(e) => setEditing({ ...editing, metric: e.target.value as GoalMetric })}>
                  {GOAL_METRICS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5"><Label htmlFor="goal-target">Alvo</Label><Input id="goal-target" type="number" min={1} max={10000} value={editing.target} onChange={(e) => setEditing({ ...editing, target: Number(e.target.value) })} /></div>
                <div className="grid gap-1.5">
                  <Label htmlFor="goal-period">Período</Label>
                  <select id="goal-period" className="h-10 rounded-md border border-input bg-transparent px-3 text-sm" value={editing.period} onChange={(e) => setEditing({ ...editing, period: e.target.value as Goal["period"] })}>
                    <option value="semana">Por semana</option>
                    <option value="mes">Por mês</option>
                  </select>
                </div>
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button className="h-11" onClick={submit} disabled={!editing || !(editing.target >= 1)}>Salvar meta</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
