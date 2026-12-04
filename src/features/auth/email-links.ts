import { supabase } from "@/integrations/supabase/client";
import { authErrorMessage, AUTH_ROUTES } from "./auth-core";

type Result = { ok: true } | { ok: false; message: string };

/**
 * Destinos dos links enviados por e-mail. Precisam constar em
 * Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export function confirmationRedirect(origin: string) {
  return new URL(AUTH_ROUTES.signIn, origin).toString();
}
export function recoveryRedirect(origin: string) {
  return new URL(AUTH_ROUTES.resetPassword, origin).toString();
}

export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<Result & { needsConfirmation?: boolean }> {
  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: confirmationRedirect(window.location.origin) },
    });
    if (error) return { ok: false, message: authErrorMessage(error) };
    // Sem sessão = o projeto exige confirmação de e-mail antes do primeiro acesso.
    return { ok: true, needsConfirmation: !data.session };
  } catch (error) {
    return { ok: false, message: authErrorMessage(error as { message?: string }) };
  }
}

export async function resendConfirmation(email: string): Promise<Result> {
  try {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: confirmationRedirect(window.location.origin) },
    });
    return error ? { ok: false, message: authErrorMessage(error) } : { ok: true };
  } catch (error) {
    return { ok: false, message: authErrorMessage(error as { message?: string }) };
  }
}

export async function requestPasswordReset(email: string): Promise<Result> {
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: recoveryRedirect(window.location.origin),
    });
    return error ? { ok: false, message: authErrorMessage(error) } : { ok: true };
  } catch (error) {
    return { ok: false, message: authErrorMessage(error as { message?: string }) };
  }
}
