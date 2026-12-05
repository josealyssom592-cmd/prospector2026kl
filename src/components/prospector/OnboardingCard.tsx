import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Circle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useProspector } from "@/features/prospector/store";
import { useSearchQuota } from "@/features/prospector/SearchQuota";
import { useUserState } from "@/features/prospector/user-state";

type Step = { id: string; title: string; hint: string; to: "/configuracoes" | "/prospeccao" | "/leads" | "/follow-ups"; done: boolean };

/** Tutorial inicial em forma de checklist: não bloqueia o app, pode ser pulado e reaberto em Configurações. */
export function OnboardingCard() {
  const { profile, leads, followUps } = useProspector();
  const quota = useSearchQuota();
  const { loaded, onboarding, saveOnboarding } = useUserState();
  const contacted = leads.some((l) => !!l.lastContact || l.history?.some((h) => h.label.startsWith("Contato registrado")));
  const steps: Step[] = [
    { id: "perfil", title: "Preencha seu nome", hint: "Ele assina suas abordagens. O nome da sua empresa é opcional.", to: "/configuracoes", done: !!(profile.personalName.trim() || profile.companyName.trim()) },
    { id: "pesquisa", title: "Faça sua primeira pesquisa", hint: "Escolha país, cidade e nicho. Cada pesquisa nova usa 1 das 10 do lote.", to: "/prospeccao", done: quota.used > 0 || (onboarding.completed ?? []).includes("pesquisa") },
    { id: "lead", title: "Salve uma empresa", hint: "Ela entra na sua carteira e não volta nas próximas buscas.", to: "/prospeccao", done: leads.length > 0 || (onboarding.completed ?? []).includes("lead") },
    { id: "contato", title: "Aborde e marque como contatado", hint: "Abrir o WhatsApp não marca contato: confirme com “Marcar como contatado”.", to: "/leads", done: contacted || (onboarding.completed ?? []).includes("contato") },
    { id: "followup", title: "Agende um follow-up", hint: "Os retornos de hoje aparecem no sino do topo.", to: "/leads", done: followUps.length > 0 || (onboarding.completed ?? []).includes("followup") },
  ];
  const doneIds = steps.filter((s) => s.done).map((s) => s.id);
  const all = doneIds.length === steps.length;

  // Guarda o progresso na conta (não só neste navegador), sem regredir passos já feitos.
  useEffect(() => {
    if (!loaded) return;
    const saved = new Set(onboarding.completed ?? []);
    if (doneIds.every((id) => saved.has(id)) && (!all || onboarding.finishedAt)) return;
    void saveOnboarding({ ...onboarding, completed: [...new Set([...saved, ...doneIds])], finishedAt: all ? (onboarding.finishedAt ?? new Date().toISOString()) : (onboarding.finishedAt ?? null) });
  }, [loaded, doneIds.join(","), all]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!loaded || onboarding.dismissed || onboarding.finishedAt) return null;
  return (
    <Card className="gap-3 border-primary/25 p-5" aria-labelledby="onboarding-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Primeiros passos</p>
          <h2 id="onboarding-title" className="mt-1 text-lg font-semibold tracking-tight">Comece a prospectar em 5 passos ({doneIds.length}/{steps.length})</h2>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void saveOnboarding({ ...onboarding, dismissed: true })} aria-label="Pular tutorial">
          <X className="size-4" aria-hidden />
          Pular
        </Button>
      </div>
      <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {steps.map((s) => (
          <li key={s.id} className={`rounded-xl border p-3 text-sm ${s.done ? "border-success/30 bg-success/5" : "border-border"}`}>
            <p className="flex items-center gap-2 font-medium">
              {s.done ? <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Concluído" /> : <Circle className="size-4 shrink-0 text-muted-foreground" aria-label="Pendente" />}
              {s.title}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{s.hint}</p>
            {!s.done ? <Link to={s.to} className="mt-2 inline-block text-xs font-semibold text-primary hover:underline">Fazer agora →</Link> : null}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">Você pode reabrir este tutorial em Configurações.</p>
    </Card>
  );
}

/** Botão para reabrir o tutorial (Configurações). */
export function ReopenOnboardingButton() {
  const { loaded, onboarding, saveOnboarding } = useUserState();
  return (
    <Button variant="outline" disabled={!loaded} onClick={() => void saveOnboarding({ ...onboarding, dismissed: false, finishedAt: null })}>
      Mostrar o tutorial de primeiros passos no Painel
    </Button>
  );
}
