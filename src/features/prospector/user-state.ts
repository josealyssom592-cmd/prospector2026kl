import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getStorageUser } from "@/features/auth/user-storage";

/**
 * Estado do app por conta (progresso do onboarding e metas pessoais) em prospector_user_state.
 * O banco é a fonte (RLS: só a própria linha); nada disso fica no navegador depois de sair da conta.
 */
export type GoalMetric = "leadsSaved" | "contactsConfirmed" | "replies" | "followUpsDone" | "salesWon";
export type GoalStatus = "ativa" | "pausada" | "encerrada";
export type Goal = { id: string; title: string; metric: GoalMetric; target: number; period: "semana" | "mes"; status: GoalStatus; createdAt: string };
export type Onboarding = { completed?: string[]; dismissed?: boolean; finishedAt?: string | null };
type State = { userId: string | null; loaded: boolean; onboarding: Onboarding; goals: Goal[]; error: string | null };

let state: State = { userId: null, loaded: false, onboarding: {}, goals: [], error: null };
const listeners = new Set<() => void>();
let loading: string | null = null;
const emit = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

const METRICS: GoalMetric[] = ["leadsSaved", "contactsConfirmed", "replies", "followUpsDone", "salesWon"];
function cleanGoals(raw: unknown): Goal[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((g): g is Goal => !!g && typeof g === "object" && typeof (g as Goal).id === "string" && METRICS.includes((g as Goal).metric))
    .map((g) => ({ ...g, title: String(g.title ?? "").slice(0, 80), target: Math.max(1, Math.min(10000, Math.trunc(Number(g.target) || 1))) }))
    .slice(0, 30);
}

async function load(userId: string) {
  if (loading === userId) return;
  loading = userId;
  emit({ userId, loaded: false, onboarding: {}, goals: [], error: null });
  const { data, error } = await supabase.from("prospector_user_state" as never).select("onboarding, goals").eq("user_id", userId).maybeSingle();
  if (getStorageUser() !== userId) return;
  loading = null;
  if (error) return emit({ loaded: true, error: "Não foi possível carregar suas metas e o tutorial." });
  const row = (data ?? {}) as { onboarding?: Onboarding; goals?: unknown };
  emit({ loaded: true, onboarding: row.onboarding && typeof row.onboarding === "object" ? row.onboarding : {}, goals: cleanGoals(row.goals) });
}

async function save(patch: { onboarding?: Onboarding; goals?: Goal[] }) {
  const userId = state.userId;
  if (!userId) return false;
  const previous = { onboarding: state.onboarding, goals: state.goals };
  emit(patch);
  const row = { user_id: userId, onboarding: patch.onboarding ?? state.onboarding, goals: patch.goals ?? state.goals };
  const { error } = await supabase.from("prospector_user_state" as never).upsert(row as never, { onConflict: "user_id" });
  if (error) {
    if (state.userId === userId) emit({ ...previous, error: "Não foi possível salvar na sua conta. Tente novamente." });
    return false;
  }
  emit({ error: null });
  return true;
}

export function useUserState() {
  const snapshot = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
  const userId = getStorageUser();
  useEffect(() => {
    if (userId && (state.userId !== userId || (!state.loaded && loading !== userId))) void load(userId);
    if (!userId && state.userId) emit({ userId: null, loaded: false, onboarding: {}, goals: [], error: null });
  }, [userId]);
  const active = snapshot.userId === userId && snapshot.loaded;
  return {
    loaded: active,
    error: snapshot.error,
    onboarding: active ? snapshot.onboarding : {},
    goals: active ? snapshot.goals : [],
    saveOnboarding: (onboarding: Onboarding) => save({ onboarding }),
    saveGoals: (goals: Goal[]) => save({ goals }),
  };
}
