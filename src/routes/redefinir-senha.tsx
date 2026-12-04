import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AuthAlert,
  AuthField,
  AuthForm,
  AuthLayout,
  SessionLoading,
  SubmitLabel,
} from "@/components/auth/AuthLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  authErrorMessage,
  AUTH_ROUTES,
  linkErrorFromUrl,
  MIN_PASSWORD_LENGTH,
  passwordProblem,
} from "@/features/auth/auth-core";

export const Route = createFileRoute("/redefinir-senha")({
  head: () => ({
    meta: [{ title: "Nova senha | Prospector" }, { name: "robots", content: "noindex" }],
  }),
  component: ResetPasswordPage,
});

/**
 * O link de recuperação do Supabase abre uma sessão temporária (evento
 * PASSWORD_RECOVERY). Com ela, a nova senha é gravada por updateUser.
 */
function ResetPasswordPage() {
  const { status } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    setLinkError(linkErrorFromUrl(window.location.href));
  }, []);

  if (status === "loading") return <SessionLoading label="Validando o link…" />;

  if (status === "signed-out") {
    return (
      <AuthLayout
        title="Link inválido ou expirado"
        footer={
          <Link to={AUTH_ROUTES.signIn} className="font-medium text-primary hover:underline">
            Voltar para entrar
          </Link>
        }
      >
        <div className="space-y-4">
          <AuthAlert>
            {linkError ?? "Abra o link mais recente enviado para o seu e-mail ou solicite um novo."}
          </AuthAlert>
          <Button asChild className="h-11 w-full">
            <Link to={AUTH_ROUTES.forgotPassword}>Solicitar novo link</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  const submit = async () => {
    setError(null);
    const problem = passwordProblem(password, confirmation);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(authErrorMessage(updateError));
      return;
    }
    toast.success("Senha atualizada.");
    void navigate({ to: "/", replace: true });
  };

  return (
    <AuthLayout title="Criar nova senha" description="Escolha uma senha nova para a sua conta.">
      <AuthForm onSubmit={submit} label="Definir nova senha">
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        <AuthField
          id="new-password"
          label="Nova senha"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          hint={`Mínimo de ${MIN_PASSWORD_LENGTH} caracteres, com letras e números.`}
          autoFocus
        />
        <AuthField
          id="new-password-confirmation"
          label="Confirmar nova senha"
          type="password"
          value={confirmation}
          onChange={setConfirmation}
          autoComplete="new-password"
        />
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          <SubmitLabel busy={busy} busyText="Salvando…">
            Salvar nova senha
          </SubmitLabel>
        </Button>
      </AuthForm>
    </AuthLayout>
  );
}
