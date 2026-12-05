import { useCallback, useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatUnlockAt, SEARCH_BATCH_LIMIT } from "@/lib/search-quota";
import { QUOTA_CHANGED_EVENT } from "./repository";
import { cn } from "@/lib/utils";

export type SearchQuotaState = { used: number; limit: number; blocked: boolean; unlockAt: string | null; loaded: boolean };

const INITIAL: SearchQuotaState = { used: 0, limit: SEARCH_BATCH_LIMIT, blocked: false, unlockAt: null, loaded: false };

/** Lote de pesquisas da conta, lido do banco (get_my_search_quota usa auth.uid()). */
export function useSearchQuota() {
  const [state, setState] = useState<SearchQuotaState>(INITIAL);
  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_my_search_quota" as never);
    if (error || !data || typeof data !== "object") return;
    const raw = data as { used?: number; limit?: number; blocked?: boolean; unlock_at?: string | null };
    setState({ used: Number(raw.used ?? 0), limit: Number(raw.limit ?? SEARCH_BATCH_LIMIT), blocked: !!raw.blocked, unlockAt: raw.unlock_at ?? null, loaded: true });
  }, []);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(QUOTA_CHANGED_EVENT, onChange);
    window.addEventListener("focus", onChange);
    return () => {
      window.removeEventListener(QUOTA_CHANGED_EVENT, onChange);
      window.removeEventListener("focus", onChange);
    };
  }, [refresh]);

  // Relê exatamente quando o bloqueio vence (o banco decide; a tela só acompanha).
  useEffect(() => {
    if (!state.blocked || !state.unlockAt) return;
    const wait = new Date(state.unlockAt).getTime() - Date.now();
    if (!Number.isFinite(wait)) return;
    const timer = window.setTimeout(() => void refresh(), Math.max(1000, Math.min(wait + 1000, 2 ** 31 - 1)));
    return () => window.clearTimeout(timer);
  }, [state.blocked, state.unlockAt, refresh]);

  return { ...state, remaining: Math.max(0, state.limit - state.used), refresh };
}

export function SearchQuotaBar({ quota, selectedCategories, className }: { quota: ReturnType<typeof useSearchQuota>; selectedCategories: number; className?: string }) {
  if (!quota.loaded) return null;
  const pct = Math.min(100, Math.round((quota.used / Math.max(1, quota.limit)) * 100));
  return (
    <div role="status" aria-live="polite" className={cn("rounded-xl border px-3 py-2.5 text-sm", quota.blocked ? "border-amber-500/40 bg-amber-500/10" : "border-border bg-muted/40", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 font-medium text-foreground">
          <Gauge className="size-4 shrink-0" aria-hidden />
          Pesquisas do lote: {quota.used}/{quota.limit}
        </span>
        <span className="text-xs text-muted-foreground">{quota.blocked ? "Limite atingido" : `${quota.remaining} disponíveis`}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
        <div className={cn("h-full rounded-full", quota.blocked ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      {quota.blocked && quota.unlockAt ? (
        <p className="mt-2 text-xs text-foreground">Novas pesquisas serão liberadas em <strong>{formatUnlockAt(quota.unlockAt)}</strong> (horário de Brasília), 24 horas após atingir o limite.</p>
      ) : (
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
          Cada nova pesquisa (nicho, cidade ou país) usa 1 do lote; carregar mais resultados da mesma pesquisa não usa.
          {selectedCategories > 1 ? ` Com ${selectedCategories} nichos selecionados, esta busca usa ${selectedCategories}.` : ""}
        </p>
      )}
    </div>
  );
}
