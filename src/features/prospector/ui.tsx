import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Business, LeadStatus } from "@/types";
import { siteLabel } from "./format";

export async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    toast.error("Não foi possível copiar neste navegador.");
  }
}

export function priorityOf(score: number) {
  if (score >= 80) return { key: "alta", label: "Alta prioridade", dot: "bg-danger" } as const;
  if (score >= 60) return { key: "media", label: "Média prioridade", dot: "bg-warning" } as const;
  return { key: "baixa", label: "Baixa prioridade", dot: "bg-muted-foreground" } as const;
}

const statusStyles: Record<LeadStatus, string> = {
  novo: "bg-muted text-muted-foreground",
  contatado: "bg-info/10 text-info",
  respondeu: "bg-info/15 text-info",
  interessado: "bg-warning/15 text-warning",
  negociacao: "bg-primary/10 text-primary",
  fechado: "bg-success/15 text-success",
  perdido: "bg-danger/10 text-danger",
};

const statusLabels: Record<LeadStatus, string> = {
  novo: "Novo",
  contatado: "Contatado",
  respondeu: "Respondeu",
  interessado: "Interessado",
  negociacao: "Negociação",
  fechado: "Fechado",
  perdido: "Perdido",
};

export function StatusBadge({ status, className }: { status: LeadStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-[0.01em]",
        statusStyles[status],
        className,
      )}
    >
      {statusLabels[status]}
    </span>
  );
}

export function SiteBadge({ business }: { business: Business }) {
  return business.website ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
      {siteLabel(business)}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-danger">
      <span className="size-2 shrink-0 rounded-full bg-danger" aria-hidden />
      {siteLabel(business)}
    </span>
  );
}

export function ScoreBar({ score, className }: { score: number; className?: string }) {
  const p = priorityOf(score);
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn(
          "h-full rounded-full transition-all",
          p.key === "alta" ? "bg-danger" : p.key === "media" ? "bg-warning" : "bg-muted-foreground",
        )}
        style={{ width: `${score}%` }}
      />
    </div>
  );
}

export function ScorePill({ score }: { score: number }) {
  const p = priorityOf(score);
  return (
    <Badge variant="outline" className="gap-1.5 font-mono tabular-nums">
      <span className={cn("size-1.5 rounded-full", p.dot)} aria-hidden />
      {score}
    </Badge>
  );
}

/** Atribuição obrigatória da fonte oficial utilizada. */
export function SourceNotice({ className, country = "BR" }: { className?: string; country?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      Dados de estabelecimentos ©{" "}
      <a
        href="https://developer.tomtom.com/search-api/documentation/search-api/points-of-interest-search"
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-2 hover:text-foreground"
      >
        TomTom Search API
      </a>
      {country === "US" ? ". Resultados nos Estados Unidos (en-US). Cobertura" : country !== "BR" ? `. Somente resultados em ${({ PT: "Portugal", ES: "Espanha", FR: "França", IT: "Itália" } as Record<string, string>)[country] ?? country}. Cobertura` : ". Somente resultados no Brasil (pt-BR). Cobertura"} conforme o retorno oficial do TomTom — não é a lista
      completa de empresas da cidade. A busca consulta o TomTom sob demanda; este projeto não mantém um catálogo
      permanente nem uma atualização diária de empresas. Os dados retornados não são armazenados para formar uma base
      persistente.
    </p>
  );
}


export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center shadow-[0_1px_2px_0_rgb(15_23_42/0.03)] sm:px-6 sm:py-14">
      <span className="mb-3 size-2 rounded-full bg-primary/70" aria-hidden />
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      {action ? <div className="mt-5 w-full sm:w-auto">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:pb-5">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:truncate sm:text-3xl">{title}</h1>
        <p className="mt-1 text-base leading-relaxed text-muted-foreground sm:text-sm">{subtitle}</p>
      </div>
      {actions ? (
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [&>*]:shrink-0 sm:mx-0 sm:shrink-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {actions}
        </div>
      ) : null}
    </header>
  );
}

