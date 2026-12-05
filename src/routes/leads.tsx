import { useEffect, useMemo, useState } from "react";
import { useDebounced } from "@/hooks/use-debounced";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, Search } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { EmailField, EmailSelectionBar } from "@/components/prospector/EmailTools";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatPhone, leadLocation } from "@/features/prospector/format";
import { countryFlag, countryName } from "@/data/countries";
import { useProspector } from "@/features/prospector/store";
import { EmptyState, PageHeader, ScorePill, SiteBadge, SourceNotice, StatusBadge } from "@/features/prospector/ui";
import { LEAD_STATUSES, type LeadStatus } from "@/types";

export const Route = createFileRoute("/leads")({
  head: () => ({
    meta: [
      { title: "Meus leads salvos | Prospector" },
      {
        name: "description",
        content: "Lista completa dos leads salvos, com status, score, país e contato.",
      },
      { property: "og:title", content: "Meus leads salvos | Prospector" },
      { property: "og:description", content: "Gerencie seus leads salvos, status e contatos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Leads,
});

const PAGE = 50;

function Leads() {
  const { leads, openLead, emailOf } = useProspector();
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const togglePick = (id: string) => setPicked((p) => ({ ...p, [id]: !p[id] }));
  const pickedLeads = leads.filter((l) => picked[l.id]);
  const selectAllWithEmail = () => {
    const withEmail = rows.filter((l) => emailOf(l));
    if (!withEmail.length) return void toast.error("Nenhum lead tem e-mail preenchido.");
    setPicked((p) => ({ ...p, ...Object.fromEntries(withEmail.map((l) => [l.id, true])) }));
    toast.success(`${withEmail.length} com e-mail selecionados.`);
  };
  const [term, setTerm] = useState("");
  const debouncedTerm = useDebounced(term);
  const [status, setStatus] = useState<LeadStatus | "todos">("todos");
  const [sort, setSort] = useState<"score" | "nome" | "recente">("score");
  const [country, setCountry] = useState<string>("todos");
  // Só oferece o filtro de país quando a carteira tem leads de mais de um país.
  const countries = useMemo(() => [...new Set(leads.map((l) => l.country ?? "BR"))].sort((a, b) => (a === "BR" ? -1 : b === "BR" ? 1 : countryName(a).localeCompare(countryName(b), "pt-BR"))), [leads]);

  const rows = useMemo(() => {
    const t = debouncedTerm.trim().toLowerCase();
    return leads
      .filter((l) => (status === "todos" ? true : l.status === status))
      .filter((l) => (country === "todos" ? true : (l.country ?? "BR") === country))
      .filter((l) =>
        t
          ? [l.name, l.category, l.city ?? "", l.neighborhood ?? "", countryName(l.country ?? "BR")].some((v) => v.toLowerCase().includes(t))
          : true,
      )
      .sort((a, b) =>
        sort === "score" ? b.score - a.score : sort === "nome" ? a.name.localeCompare(b.name) : b.savedAt.localeCompare(a.savedAt),
      );
  }, [leads, debouncedTerm, status, sort, country]);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [debouncedTerm, status, sort, country]);
  const shown = rows.slice(0, limit);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meus leads"
        subtitle="Tudo que você salvou, com status e contato — salvo na sua conta."
        actions={
          <>
            <Button asChild className="h-11 sm:h-9" disabled={leads.length === 0}>
              <Link to="/trabalhar-leads">Trabalhar leads salvos</Link>
            </Button>
            <Button variant="outline" className="h-11 sm:h-9" disabled={leads.length === 0} onClick={selectAllWithEmail}>
              <Mail className="size-4" aria-hidden />
              Selecionar todos com e-mail
            </Button>
          </>
        }
      />

      <Card className={`grid gap-3 border-border/70 bg-muted/30 p-4 ${countries.length > 1 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
        <div className="relative sm:col-span-1">
          <Search className="absolute top-3.5 left-3 size-4 text-muted-foreground sm:top-2.5" aria-hidden />
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Buscar por nome, categoria ou cidade"
            className="h-11 pl-9 sm:h-9"
          />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as LeadStatus | "todos")}>
          <SelectTrigger className="h-11 sm:h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            {LEAD_STATUSES.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {countries.length > 1 ? (
          <Select value={country} onValueChange={setCountry}>
            <SelectTrigger className="h-11 sm:h-9" aria-label="Filtrar por país">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os países</SelectItem>
              {countries.map((c) => (
                <SelectItem key={c} value={c}>
                  {countryFlag(c)} {countryName(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
          <SelectTrigger className="h-11 sm:h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="score">Maior score</SelectItem>
            <SelectItem value="nome">Nome A-Z</SelectItem>
            <SelectItem value="recente">Salvos recentemente</SelectItem>
          </SelectContent>
        </Select>
      </Card>


      {rows.length === 0 ? (
        <EmptyState
          title={leads.length === 0 ? "Nenhum lead salvo" : "Nenhum lead com esses filtros"}
          description={
            leads.length === 0
              ? "Busque empresas na prospecção e salve as que interessam."
              : "Ajuste a busca ou os filtros de status."
          }
          action={
            leads.length === 0 ? (
              <Button asChild size="sm">
                <Link to="/prospeccao">Buscar empresas</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <>
        {/* Mobile: cards de leitura rápida. Desktop: tabela completa. */}
        <div className="space-y-3 lg:hidden">
          {shown.map((l) => (
            <Card key={l.id} className="gap-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <Checkbox checked={!!picked[l.id]} onCheckedChange={() => togglePick(l.id)} aria-label={`Selecionar ${l.name}`} className="mt-0.5 size-5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{l.name}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    {l.category} · {leadLocation(l)}
                  </p>
                </div>
                <ScorePill score={l.score} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={l.status} />
                <SiteBadge business={l} />
              </div>
              <p className="text-xs text-muted-foreground">{formatPhone(l.phone, l.country)}</p>
              <EmailField business={l} />
              {l.nextAction ? (
                <p className="text-xs font-medium text-foreground">Próxima ação: {l.nextAction}</p>
              ) : null}
              <Button variant="outline" className="mt-1 h-11 w-full" onClick={() => openLead(l)}>
                Abrir lead
              </Button>
            </Card>
          ))}
        </div>

        <Card className="hidden overflow-x-auto p-0 lg:block">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-10 px-4 py-3"><Checkbox checked={rows.length > 0 && rows.every((l) => picked[l.id])} onCheckedChange={(v) => setPicked((p) => ({ ...p, ...Object.fromEntries(rows.map((l) => [l.id, v === true])) }))} aria-label="Selecionar todos" /></th>
                <th className="px-4 py-3 font-medium">Empresa</th>
                <th className="px-4 py-3 font-medium">Local</th>
                <th className="px-4 py-3 font-medium">Telefone</th>
                <th className="px-4 py-3 font-medium">E-mail</th>
                <th className="px-4 py-3 font-medium">Site</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Score</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((l) => (
                <tr key={l.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3"><Checkbox checked={!!picked[l.id]} onCheckedChange={() => togglePick(l.id)} aria-label={`Selecionar ${l.name}`} /></td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">{l.name}</p>
                    <p className="text-xs text-muted-foreground">{l.category}</p>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {leadLocation(l)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatPhone(l.phone, l.country)}</td>
                  <td className="min-w-48 px-4 py-3"><EmailField business={l} /></td>
                  <td className="px-4 py-3">
                    <SiteBadge business={l} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={l.status} />
                  </td>
                  <td className="px-4 py-3">
                    <ScorePill score={l.score} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => openLead(l)}>
                      Abrir
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        {rows.length > shown.length ? <div className="flex justify-center"><Button variant="outline" onClick={() => setLimit((n) => n + PAGE)}>Mostrar mais ({rows.length - shown.length} restantes)</Button></div> : null}
        </>
      )}

      <EmailSelectionBar items={pickedLeads} onClear={() => setPicked({})} />
      <SourceNotice />
    </div>
  );
}
