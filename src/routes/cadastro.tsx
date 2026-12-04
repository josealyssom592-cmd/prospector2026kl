import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AuthAlert,
  AuthField,
  AuthForm,
  AuthLayout,
  SessionLoading,
  SubmitLabel,
} from "@/components/auth/AuthLayout";
import { SocialSignIn } from "@/components/prospector/SocialSignIn";
import {
  AUTH_ROUTES,
  isValidEmail,
  MIN_PASSWORD_LENGTH,
  passwordProblem,
} from "@/features/auth/auth-core";
import { redirectSearch, useGuestRedirect } from "@/features/auth/useGuestRedirect";
import { resendConfirmation, signUpWithEmail } from "@/features/auth/email-links";

export const Route = createFileRoute("/cadastro")({
  validateSearch: (search: Record<string, unknown>) => redirectSearch(search),
  head: () => ({
    meta: [{ title: "Criar conta | Prospector" }, { name: "robots", content: "noindex" }],
  }),
  component: SignUpPage,
});

function SignUpPage() {
  const { redirect } = Route.useSearch();
  const status = useGuestRedirect(redirect);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (status === "loading" || status === "signed-in")
    return <SessionLoading label={status === "signed-in" ? "Entrando…" : undefined} />;

  const submit = async () => {
    setError(null);
    if (!isValidEmail(email)) {
      setError("Informe um e-mail válido.");
      return;
    }
    const problem = passwordProblem(password, confirmation);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    const result = await signUpWithEmail(email.trim(), password);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.needsConfirmation) setSentTo(email.trim());
    // Sem exigência de confirmação, o SIGNED_IN leva direto ao app.
  };

  if (sentTo) {
    const resend = async () => {
      setBusy(true);
      setNotice(null);
      setError(null);
      const result = await resendConfirmation(sentTo);
      setBusy(false);
      if (result.ok) setNotice("Enviamos um novo e-mail de confirmação.");
      else setError(result.message);
    };
    return (
      <AuthLayout
        title="Confirme seu e-mail"
        footer={
          <Link to={AUTH_ROUTES.signIn} className="font-medium text-primary hover:underline">
            Voltar para entrar
          </Link>
        }
      >
        <div className="space-y-4">
          <div className="flex gap-3 rounded-lg border border-border bg-muted/40 p-3 text-sm leading-relaxed text-foreground">
            <MailCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <p>
              Enviamos um link de confirmação para <strong className="break-all">{sentTo}</strong>.
              Abra o e-mail e confirme para ativar sua conta. Verifique também o spam.
            </p>
          </div>
          {notice ? <AuthAlert tone="success">{notice}</AuthAlert> : null}
          {error ? <AuthAlert>{error}</AuthAlert> : null}
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={busy}
            onClick={() => void resend()}
          >
            <SubmitLabel busy={busy} busyText="Enviando…">
              Reenviar e-mail
            </SubmitLabel>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Criar sua conta"
      description="Sua carteira de leads fica privada e vinculada a esta conta."
      footer={
        <>
          Já tem conta?{" "}
          <Link
            to={AUTH_ROUTES.signIn}
            search={redirect ? { redirect } : {}}
            className="font-medium text-primary hover:underline"
          >
            Entrar
          </Link>
        </>
      }
    >
      <SocialSignIn redirect={redirect} onError={setError} />
      <AuthForm onSubmit={submit} label="Criar conta com e-mail e senha">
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
        <AuthField
          id="password"
          label="Senha"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          hint={`Mínimo de ${MIN_PASSWORD_LENGTH} caracteres, com letras e números.`}
        />
        <AuthField
          id="password-confirmation"
          label="Confirmar senha"
          type="password"
          value={confirmation}
          onChange={setConfirmation}
          autoComplete="new-password"
        />
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          <SubmitLabel busy={busy} busyText="Criando conta…">
            Criar conta
          </SubmitLabel>
        </Button>
      </AuthForm>
    </AuthLayout>
  );
}
