import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  AuthAlert,
  AuthField,
  AuthForm,
  AuthLayout,
  SessionLoading,
  SubmitLabel,
} from "@/components/auth/AuthLayout";
import { AUTH_ROUTES, isValidEmail } from "@/features/auth/auth-core";
import { useGuestRedirect } from "@/features/auth/useGuestRedirect";
import { requestPasswordReset } from "@/features/auth/email-links";

export const Route = createFileRoute("/recuperar-senha")({
  head: () => ({
    meta: [{ title: "Recuperar senha | Prospector" }, { name: "robots", content: "noindex" }],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const status = useGuestRedirect(undefined);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (status === "loading" || status === "signed-in") return <SessionLoading />;

  const submit = async () => {
    setError(null);
    if (!isValidEmail(email)) {
      setError("Informe um e-mail válido.");
      return;
    }
    setBusy(true);
    const result = await requestPasswordReset(email.trim());
    setBusy(false);
    // Mesma resposta exista ou não a conta, para não revelar quais e-mails estão cadastrados.
    if (result.ok) setSent(true);
    else setError(result.message);
  };

  return (
    <AuthLayout
      title="Recuperar senha"
      description="Informe o e-mail da sua conta. Enviaremos um link para criar uma nova senha."
      footer={
        <Link to={AUTH_ROUTES.signIn} className="font-medium text-primary hover:underline">
          Voltar para entrar
        </Link>
      }
    >
      {sent ? (
        <AuthAlert tone="success">
          Se houver uma conta com <strong className="break-all">{email.trim()}</strong>, você
          receberá um link para redefinir a senha em instantes. Verifique também o spam.
        </AuthAlert>
      ) : (
        <AuthForm onSubmit={submit} label="Solicitar link de redefinição de senha">
          {error ? <AuthAlert>{error}</AuthAlert> : null}
          <AuthField
            id="email"
            label="E-mail"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            autoFocus
          />
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            <SubmitLabel busy={busy} busyText="Enviando…">
              Enviar link
            </SubmitLabel>
          </Button>
        </AuthForm>
      )}
    </AuthLayout>
  );
}
