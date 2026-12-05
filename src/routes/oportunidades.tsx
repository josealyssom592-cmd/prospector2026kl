import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Flame, Globe, MessageCircle, Phone, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateSiteDialog } from "@/components/prospector/CreateSiteDialog";
import { LeadCard } from "@/components/prospector/LeadCard";
import { useProspector } from "@/features/prospector/store";
import { EmptyState, PageHeader, SourceNotice } from "@/features/prospector/ui";
import { normalizePhone } from "@/features/prospector/format";
import { cn } from "@/lib/utils";
import type { Business } from "@/types";
import { QuickOpportunitySearch } from "@/components/prospector/QuickOpportunitySearch";
import { newOpportunities, opportunityMatches, type OpportunityFilters } from "@/features/prospector/opportunity-search";
import { readContacted } from "@/features/prospector/contacted";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/oportunidades")({
  head: () => ({
    meta: [
      { title: "Oportunidades sem site | Prospector" },
      {
        name: "description",
        content:
          "Ranking das melhores oportunidades: empresas sem site informado, com telefone e alto potencial de fechar um projeto.",
      },
      { property: "og:title", content: "Oportunidades sem site | Prospector" },
      {
        property: "og:description",
        content: "Ranking de empresas sem site informado e com contato disponível.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Oportunidades,
});

const filters = [
  { key: "sem-site", label: "Sem site", icon: Globe },
  { key: "telefone", label: "Com telefone", icon: Phone },
  { key: "whatsapp", label: "WhatsApp provável", icon: MessageCircle },
  { key: "quente", label: "Score alto (80+)", icon: Flame },
  { key: "bem-avaliada", label: "Bem avaliada (4.5+)", icon: Star },
] as const;

type FilterKey = (typeof filters)[number]["key"];

function Oportunidades() {
  const { leads, search, loadMore, loadingMore } = useProspector();
  const [mode, setMode] = useState("atual");
  const [quickFilters, setQuickFilters] = useState<OpportunityFilters>({ onlyNoSite: true, onlyPhone: false, highPotential: false, minScore: 0 });
  const [limit, setLimit] = useState(50);
  const [active, setActive] = useState<FilterKey[]>(["sem-site"]);
  const [siteFor, setSiteFor] = useState<Business | null>(null);

  const pool = useMemo<Business[]>(() => {
    const map = new Map<string, Business>();
    for (const b of [...leads, ...search.results]) if (!map.has(b.id)) map.set(b.id, b);
    return [...map.values()];
  }, [leads, search.results]);

  const items = useMemo(
    () =>
      pool
        .filter((b) => {
          if (active.includes("sem-site") && b.website) return false;
          if (active.includes("telefone") && !b.phone) return false;
          if (active.includes("whatsapp") && !normalizePhone(b.phone)) return false;
          if (active.includes("quente") && b.score < 80) return false;
          if (active.includes("bem-avaliada") && (b.rating === null || b.rating < 4.5)) return false;
          return true;
        })
        .sort((a, b) => b.score - a.score),
    [pool, active],
  );

  // A TomTom não fornece nota: o filtro de avaliação só aparece se algum item tiver nota real.
  const hasRatings = pool.some((b) => b.rating !== null);
  const visibleFilters = filters.filter((f) => f.key !== "bem-avaliada" || hasRatings);
  const toggle = (key: FilterKey) =>
    setActive((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const quickItems = useMemo(() => newOpportunities(search.results, leads, readContacted()).filter((b) => opportunityMatches(b, quickFilters)).sort((a, b) => b.score - a.score), [search.results, leads, quickFilters]);
  const displayed = mode === "rapido" ? quickItems : items;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Oportunidades"
        subtitle="Empresas com maior chance de fechar: pontuadas pelos dados disponíveis na fonte."
      />
      <Tabs value={mode} onValueChange={(value) => { setMode(value); setLimit(50); }}><TabsList className="grid h-12 w-full grid-cols-2 sm:w-80"><TabsTrigger value="atual" className="h-10">Modo atual</TabsTrigger><TabsTrigger value="rapido" className="h-10">Modo rápido</TabsTrigger></TabsList></Tabs>
      {mode === "rapido" ? <QuickOpportunitySearch filters={quickFilters} onFiltersChange={setQuickFilters} /> : null}

      {mode === "atual" ? <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {visibleFilters.map((f) => (
          <Button variant="outline"
            key={f.key}
            type="button"
            onClick={() => toggle(f.key)}
            className={cn(
              "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all sm:min-h-0 sm:py-1.5",
              active.includes(f.key)
                ? "border-primary/70 bg-primary/10 text-primary shadow-[0_1px_2px_0_rgb(15_23_42/0.06)]"
                : "border-border bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground",
            )}
          >
            <f.icon className="size-3.5" aria-hidden />
            {f.label}
          </Button>
        ))}
      </div> : null}





      {displayed.length === 0 ? (
        <EmptyState
          title="Nada por aqui ainda"
          description="Faça uma busca na prospecção ou ajuste os filtros para ver oportunidades."
          action={
            <Button asChild size="sm">
              <Link to="/prospeccao">Buscar empresas</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {displayed.slice(0, limit).map((b) => (
            <LeadCard key={b.id} business={b} onCreateSite={setSiteFor} />
          ))}
        </div>
      )}
      {displayed.length > limit ? <Button variant="outline" onClick={() => setLimit((value) => value + 50)}>Mostrar mais ({displayed.length - limit})</Button> : null}
      {mode === "rapido" && search.outcome?.nextPageToken ? <Button variant="outline" disabled={loadingMore || search.status === "loading"} onClick={() => void loadMore()}>{loadingMore ? "Carregando…" : "Continuar última categoria"}</Button> : null}

      <SourceNotice country={mode === "rapido" ? search.criteria?.country ?? "BR" : "BR"} />
      <CreateSiteDialog business={siteFor} onOpenChange={(open) => !open && setSiteFor(null)} />
    </div>
  );
}
