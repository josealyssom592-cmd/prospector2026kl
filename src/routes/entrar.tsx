import { useEffect, useState } from "react";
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
import { SocialSignIn } from "@/components/prospector/SocialSignIn";
import { supabase } from "@/integrations/supabase/client";
import {
  authErrorMessage,
  AUTH_ROUTES,
  isEmailNotConfirmed,
  isValidEmail,
  linkErrorFromUrl,
} from "@/features/auth/auth-core";
import { redirectSearch, useGuestRedirect } from "@/features/auth/useGuestRedirect";
import { resendConfirmation } from "@/features/auth/email-links";

export const Route = createFileRoute("/entrar")({
  validateSearch: (search: Record<string, unknown>) => redirectSearch(search),
  head: () => ({
    meta: [{ title: "Entrar | Prospector" }, { name: "robots", content: "noindex" }],
  }),
  component: SignInPage,
});

function SignInPage() {
  const { redirect } = Route.useSearch();
  const status = useGuestRedirect(redirect);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);

  // Erros de links de e-mail (confirmação expirada etc.) chegam no endereço.
  useEffect(() => {
    const linkError = linkErrorFromUrl(window.location.href);
    if (linkError) setError(linkError);
  }, []);

  if (status === "loading" || status === "signed-in")
    return <SessionLoading label={status === "signed-in" ? "Entrando…" : undefined} />;

  const submit = async () => {
    setError(null);
    setNotice(null);
    setUnconfirmed(false);
    if (!isValidEmail(email)) {
      setError("Informe um e-mail válido.");
      return;
    }
    if (!password) {
      setError("Informe sua senha.");
      return;
    }
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (signInError) {
      setError(authErrorMessage(signInError));
      setUnconfirmed(isEmailNotConfirmed(signInError));
    }
    // Com sucesso, o AuthProvider recebe SIGNED_IN e useGuestRedirect leva ao destino.
  };

  const resend = async () => {
    setBusy(true);
    const result = await resendConfirmation(email.trim());
    setBusy(false);
    if (result.ok) {
      setNotice("Enviamos um novo e-mail de confirmação.");
      setError(null);
      setUnconfirmed(false);
    } else setError(result.message);
  };

  return (
    <AuthLayout
      title="Entrar na sua conta"
      description="Acesse sua carteira de leads, follow-ups e buscas."
      footer={
        <>
          Ainda não tem conta?{" "}
          <Link
            to={AUTH_ROUTES.signUp}
            search={redirect ? { redirect } : {}}
            className="font-medium text-primary hover:underline"
          >
            Criar conta
          </Link>
        </>
      }
    >
      <SocialSignIn redirect={redirect} onError={setError} />
      <AuthForm onSubmit={submit} label="Entrar com e-mail e senha">
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        {notice ? <AuthAlert tone="success">{notice}</AuthAlert> : null}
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
          autoComplete="current-password"
        />
        <div className="flex justify-end">
          <Link
            to={AUTH_ROUTES.forgotPassword}
            className="text-sm font-medium text-primary hover:underline"
          >
            Esqueci minha senha
          </Link>
        </div>
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          <SubmitLabel busy={busy} busyText="Entrando…">
            Entrar
          </SubmitLabel>
        </Button>
        {unconfirmed ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={busy || !isValidEmail(email)}
            onClick={() => void resend()}
          >
            Reenviar e-mail de confirmação
          </Button>
        ) : null}
      </AuthForm>
    </AuthLayout>
  );
}
