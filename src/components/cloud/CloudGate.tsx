import { CloudOff, RefreshCw } from "lucide-react";
import { SessionLoading } from "@/components/auth/AuthLayout";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/AuthProvider";

export function DataLoading() {
  return <SessionLoading label="Carregando seus dados…" />;
}

export function CloudUnavailable({ onRetry }: { onRetry: () => void }) {
  const { signOut } = useAuth();
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-sm" role="alert">
        <CloudOff className="mx-auto size-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-base font-semibold text-foreground">Não foi possível carregar seus dados</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Verifique sua conexão com a internet. Seus leads continuam salvos na sua conta.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Button onClick={onRetry} className="h-11">
            <RefreshCw className="size-4" aria-hidden />
            Tentar novamente
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sair da conta
          </Button>
        </div>
      </div>
    </main>
  );
}
