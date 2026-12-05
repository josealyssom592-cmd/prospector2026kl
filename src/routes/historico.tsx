import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { countryFlag, countryName } from "@/data/countries";
import { EmptyState, PageHeader } from "@/features/prospector/ui";

export const Route = createFileRoute("/historico")({
  head: () => ({
    meta: [
      { title: "Histórico de pesquisas | Prospector" },
      { name: "description", content: "Consulte as pesquisas de empresas que você já fez, com parâmetros, data e quantidade de resultados." },
    ],
  }),
  component: SearchHistory,
});

type Row = {
  request_id: string;
  status: "reserved" | "committed" | "released";
  country: string | null;
  category: string | null;
  term: string | null;
  city: string | null;
  state: string | null;
  results_count: number | null;
  error_code: string | null;
  created_at: string;
};

const PAGE = 20;
const STATUS: Record<Row["status"], { label: string; cls: string }> = {
  committed: { label: "Concluída", cls: "bg-success/15 text-success" },
  released: { label: "Não concluída (não contou no lote)", cls: "bg-muted text-muted-foreground" },
  reserved: { label: "Em andamento", cls: "bg-warning/15 text-warning" },
};

/** Só letras, números, espaço e hífen: evita quebrar o filtro .or() do PostgREST. */
export function sanitizeTerm(raw: string) {
  return raw.normalize("NFC").replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

function SearchHistory() {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQuery(sanitizeTerm(term));
      setPage(0);
    }, 300);
    return () => window.clearTimeout(t);
  }, [term]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    // RLS limita às pesquisas da própria conta (search_requests: SELECT apenas user_id = auth.uid()).
    let req = supabase
      .from("search_requests" as never)
      .select("request_id, status, country, category, term, city, state, results_count, error_code, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (query) req = req.or(["category", "term", "city", "state", "country"].map((c) => `${c}.ilike.*${query}*`).join(","));
    void req.then(({ data, count, error: err }) => {
      if (!alive) return;
      setLoading(false);
      if (err) return setError("Não foi possível carregar o histórico. Tente novamente.");
      setError(null);
      setRows((data ?? []) as unknown as Row[]);
      setTotal(count ?? 0);
    });
    return () => {
      alive = false;
    };
  }, [page, query]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <div className="space-y-6">
      <PageHeader title="Histórico de pesquisas" subtitle="Somente as suas pesquisas: parâmetros, data e quantidade de resultados." />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Filtrar por nicho, cidade, estado ou país" className="h-11 sm:max-w-sm" aria-label="Filtrar histórico" />
        <p className="text-xs text-muted-foreground">{total} pesquisa(s)</p>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {loading && rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : rows.length === 0 ? (
        <EmptyState title="Nenhuma pesquisa encontrada" description={query ? "Nenhuma pesquisa corresponde ao filtro." : "Faça uma busca de empresas para ela aparecer aqui."} action={<Button asChild size="sm"><Link to="/prospeccao">Buscar empresas</Link></Button>} />
      ) : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.request_id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium"><History className="size-4 shrink-0 text-primary" aria-hidden /><span className="break-words">{[r.category, r.term].filter(Boolean).join(" · ") || "Pesquisa"}</span></p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {r.country ? `${countryFlag(r.country)} ${countryName(r.country)}` : ""}
                    {[r.city, r.state].filter(Boolean).length ? ` · ${[r.city, r.state].filter(Boolean).join(" - ")}` : ""}
                    {" · "}
                    {new Date(r.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-muted-foreground/80">ID {r.request_id.slice(0, 8)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {r.status === "committed" ? <span className="font-medium">{r.results_count ?? 0} resultado(s)</span> : null}
                  <span className={`rounded-full px-2 py-1 font-medium ${STATUS[r.status]?.cls ?? ""}`}>{STATUS[r.status]?.label ?? r.status}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {total > PAGE ? (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" className="h-10" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" />Anterior</Button>
          <span className="text-sm text-muted-foreground">Página {page + 1} de {pages}</span>
          <Button variant="outline" size="sm" className="h-10" disabled={page + 1 >= pages || loading} onClick={() => setPage((p) => p + 1)}>Próxima<ChevronRight className="size-4" /></Button>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">Guardamos apenas os parâmetros da pesquisa e a quantidade de resultados — não os dados das empresas retornadas pela fonte. Para ver empresas de novo, faça uma nova pesquisa (conta 1 no lote).</p>
    </div>
  );
}
