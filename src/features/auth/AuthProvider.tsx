import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { claimLegacyData, clearAccountCaches, getStorageUser, setStorageUser } from "./user-storage";

export type AuthStatus = "loading" | "signed-in" | "signed-out";

type AuthContextValue = {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  /** Verdadeiro quando a sessão veio de um link de recuperação de senha. */
  recovery: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Prepara o armazenamento local da conta antes de qualquer tela privada montar. */
function bindStorage(session: Session | null) {
  const userId = session?.user.id ?? null;
  if (userId && typeof window !== "undefined") {
    try {
      claimLegacyData(window.localStorage, userId);
    } catch {
      /* armazenamento indisponível: a conta começa vazia */
    }
  }
  setStorageUser(userId);
}

/**
 * Sessão do Supabase Auth: persistida pelo próprio supabase-js no localStorage
 * (`sb-<projeto>-auth-token`) e renovada automaticamente (autoRefreshToken).
 * A verificação que vale para dados e buscas é a do servidor (requireSupabaseAuth).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    let active = true;
    const apply = (next: Session | null) => {
      if (!active) return;
      bindStorage(next);
      setSession(next);
      setStatus(next ? "signed-in" : "signed-out");
    };
    void supabase.auth
      .getSession()
      .then(({ data }) => apply(data.session))
      .catch(() => apply(null));
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") setRecovery(false);
      apply(next);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    // Remove as cópias locais da nuvem desta conta (se já sincronizadas) antes de esquecer a conta ativa.
    try {
      clearAccountCaches(window.localStorage, getStorageUser());
    } catch {
      /* armazenamento indisponível */
    }
    // "local" encerra a sessão deste navegador mesmo sem rede; o token é descartado.
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    bindStorage(null);
    setSession(null);
    setRecovery(false);
    setStatus("signed-out");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, session, user: session?.user ?? null, recovery, signOut }),
    [status, session, recovery, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth precisa estar dentro de AuthProvider.");
  return context;
}
