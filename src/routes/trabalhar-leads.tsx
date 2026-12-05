import { LanguagePicker } from "@/features/prospector/language";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Copy, MessageCircle, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useApproaches } from "@/features/prospector/templates";
import { formatPhone, ratingLabel, whatsappLink } from "@/features/prospector/format";
import { useProspector } from "@/features/prospector/store";
import { EmptyState, PageHeader, ScorePill, SiteBadge, SourceNotice, copyText } from "@/features/prospector/ui";
import { MessageStatus } from "@/components/prospector/MessageStatus";
import { useCountryPreference, setCountryPreference, useProspectingPreferences } from "@/features/prospector/preferences";

type Style = string;

export const Route = createFileRoute("/trabalhar-leads")({
  head: () => ({
    meta: [
      { title: "Trabalhar leads salvos | Prospector" },
      {
        name: "description",
        content:
          "Selecione seus leads salvos e percorra um por vez, com mensagem personalizada e WhatsApp aberto manualmente.",
      },
      { property: "og:title", content: "Trabalhar leads salvos | Prospector" },
      {
        property: "og:description",
        content: "Fluxo guiado para trabalhar os leads salvos que você escolher, um a um.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WorkSavedLeads,
});

function WorkSavedLeads() {
  const { leads, profile, openLead } = useProspector();
  const approaches = useApproaches();
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const preferences = useProspectingPreferences();
  const queue = useMemo(() => leads.filter((l) => picked[l.id]), [leads, picked]);
  const selectedCount = queue.length;
  const current = queue[index];
  const country = current?.country ?? preferences.country;
  const preference = useCountryPreference(country);
  const style = preference.style;
  const setStyle = (style: Style) => setCountryPreference(country, { style });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [secondEdits, setSecondEdits] = useState<Record<string, string>>({});
  // Trocar o idioma mostra a versão traduzida, descartando edições no idioma anterior.
  useEffect(() => {
    setEdits({});
    setSecondEdits({});
  }, [preference.language, style]);

  const toggle = (id: string) => setPicked((p) => ({ ...p, [id]: !p[id] }));
  const setAll = (value: boolean) =>
    setPicked(value ? Object.fromEntries(leads.map((l) => [l.id, true])) : {});

  if (leads.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader title="Trabalhar leads salvos" subtitle="Escolha os leads salvos e atenda um por vez." />
        <EmptyState
          title="Nenhum lead salvo"
          description="Salve empresas na prospecção para trabalhá-las aqui."
          action={
            <Button asChild>
              <Link to="/prospeccao">Buscar empresas</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (!running || !current) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Trabalhar leads salvos"
          subtitle="Marque os leads que quer trabalhar agora e inicie o fluxo, um por vez."
          actions={
            <>
              <Button variant="outline" className="h-11 sm:h-9" onClick={() => setAll(true)}>
                Marcar todos
              </Button>
              <Button variant="outline" className="h-11 sm:h-9" onClick={() => setAll(false)}>
                Limpar
              </Button>
              <Button
                className="h-11 sm:h-9"
                disabled={selectedCount === 0}
                onClick={() => {
                  setIndex(0);
                  setRunning(true);
                }}
              >
                <Play className="size-4" aria-hidden />
                Iniciar ({selectedCount})
              </Button>
            </>
          }
        />

        <Card className="gap-0 divide-y divide-border overflow-hidden p-0">
          {leads.map((l) => (
            <label key={l.id} className="flex cursor-pointer items-start gap-3 px-4 py-3.5 transition-colors hover:bg-muted/45">
              <Checkbox
                checked={!!picked[l.id]}
                onCheckedChange={() => toggle(l.id)}
                aria-label={`Selecionar ${l.name}`}
                className="mt-0.5"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{l.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {l.category}
                  {l.city ? ` · ${l.city}` : ""}
                  {l.state ? ` - ${l.state}` : ""}
                  {l.phone ? ` · ${formatPhone(l.phone, l.country)}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <SiteBadge business={l} />
                <ScorePill score={l.score} />
              </span>
            </label>
          ))}
        </Card>

        <SourceNotice />
      </div>
    );
  }

  const generated = approaches.first(style, current, profile);
  const text = edits[current.id] ?? generated;
  const second = secondEdits[current.id] ?? approaches.second(style, current, profile);
  const wa = whatsappLink(current.phone, current.country);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Trabalhar leads salvos"
        subtitle={`${index + 1} de ${selectedCount} leads selecionados.`}
        actions={
          <Button
            variant="outline"
            className="h-11 sm:h-9"
            onClick={() => {
              setRunning(false);
              setIndex(0);
            }}
          >
            <RotateCcw className="size-4" aria-hidden />
            Voltar à seleção
          </Button>
        }
      />

      <Progress value={((index + 1) / selectedCount) * 100} className="h-2" />

      <Card className="gap-4 p-5">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {index + 1} de {selectedCount}
          </p>
          <h2 className="mt-1 text-xl font-bold text-foreground">{current.name}</h2>
          <p className="text-sm text-muted-foreground">
            {current.category}
            {current.city ? ` · ${current.city}` : ""}
            {current.state ? ` - ${current.state}` : ""}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{ratingLabel(current)}</p>
          <p className="text-sm font-medium text-foreground">{formatPhone(current.phone, current.country)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <SiteBadge business={current} />
            <ScorePill score={current.score} />
          </div>
        </div>

        <div className="space-y-2">
          <LanguagePicker country={country} />
          <MessageStatus {...approaches.status(style, current, profile)} />
          <Select value={style} onValueChange={(v) => setStyle(v as Style)}>
            <SelectTrigger className="h-11 sm:h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {approaches.list.map((s) => (
                <SelectItem key={s.key} value={s.key}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs font-semibold text-muted-foreground">1ª mensagem — abertura</p>
          <Textarea
            value={text}
            rows={7}
            onChange={(e) => setEdits((prev) => ({ ...prev, [current.id]: e.target.value }))}
            aria-label="Mensagem personalizada deste lead"
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button disabled={!text} variant="outline" className="h-11" onClick={() => void copyText(text, "Mensagem copiada.")}>
              <Copy className="size-4" aria-hidden />
              Copiar 1ª mensagem
            </Button>
            {wa ? (
              <Button
                disabled={!text}
                className="h-11"
                onClick={() =>
                  window.open(`${wa}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer")
                }
              >
                <MessageCircle className="size-4" aria-hidden />
                Abrir WhatsApp
              </Button>
            ) : (
              <Button className="h-11" variant="secondary" onClick={() => toast.info("Telefone não disponível.")}>
                <MessageCircle className="size-4" aria-hidden />
                Abrir WhatsApp
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-xs font-semibold text-muted-foreground">
            2ª mensagem — envie depois que a pessoa responder ("Sim", "Sou eu", "Pois não"...)
          </p>
          <Textarea
            value={second}
            rows={7}
            onChange={(e) => setSecondEdits((prev) => ({ ...prev, [current.id]: e.target.value }))}
            aria-label="Segunda mensagem deste lead"
          />
          <Button disabled={!second} variant="outline" className="h-11 w-full sm:w-auto" onClick={() => void copyText(second, "2ª mensagem copiada.")}>
            <Copy className="size-4" aria-hidden />
            Copiar 2ª mensagem
          </Button>
        </div>

        <Button variant="ghost" className="h-11" onClick={() => openLead(current.id)}>
          Ver detalhes do lead
        </Button>

        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            variant="outline"
            className="h-12"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(i - 1, 0))}
          >
            <ArrowLeft className="size-5" aria-hidden />
            Anterior
          </Button>
          <Button
            className="h-12"
            disabled={index >= selectedCount - 1}
            onClick={() => setIndex((i) => Math.min(i + 1, selectedCount - 1))}
          >
            Próximo
            <ArrowRight className="size-5" aria-hidden />
          </Button>
        </div>
      </Card>

      <SourceNotice />
    </div>
  );
}
