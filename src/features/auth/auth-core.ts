/** Regras puras da autenticação (sem React nem rede), cobertas por testes. */

export const AUTH_ROUTES = {
  signIn: "/entrar",
  signUp: "/cadastro",
  forgotPassword: "/recuperar-senha",
  resetPassword: "/redefinir-senha",
} as const;

/** Rotas públicas: tudo o que não está aqui pertence à área autenticada. */
const PUBLIC_PATHS = new Set<string>(Object.values(AUTH_ROUTES));

export const MIN_PASSWORD_LENGTH = 8;

function normalizePath(pathname: string) {
  const path = pathname.split(/[?#]/)[0] || "/";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(normalizePath(pathname));
}

/** Telas de entrada/cadastro: quem já tem sessão é levado de volta ao app. */
export function isGuestOnlyPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return (
    path === AUTH_ROUTES.signIn ||
    path === AUTH_ROUTES.signUp ||
    path === AUTH_ROUTES.forgotPassword
  );
}

/**
 * Destino seguro depois do login. Aceita apenas caminhos internos da área
 * autenticada; bloqueia URLs absolutas, `//host`, barras invertidas e laços
 * de volta às telas de autenticação.
 */
export function safeRedirect(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  for (let i = 0; i < value.length; i++) if (value.charCodeAt(i) < 32) return fallback;
  if (isPublicPath(value)) return fallback;
  return value.length > 512 ? fallback : value;
}

/** Monta o endereço de login preservando o destino solicitado. */
export function signInHref(from: string): string {
  const target = safeRedirect(from, "");
  return target && target !== "/"
    ? `${AUTH_ROUTES.signIn}?redirect=${encodeURIComponent(target)}`
    : AUTH_ROUTES.signIn;
}

type AuthErrorLike =
  { code?: unknown; status?: unknown; message?: unknown; name?: unknown } | null | undefined;

const MESSAGES = {
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed:
    "Confirme seu e-mail antes de entrar. Procure a mensagem de confirmação na sua caixa de entrada.",
  user_already_exists: "Já existe uma conta com este e-mail. Entre ou recupere a senha.",
  email_exists: "Já existe uma conta com este e-mail. Entre ou recupere a senha.",
  weak_password: `Escolha uma senha mais forte, com pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
  same_password: "A nova senha precisa ser diferente da atual.",
  over_email_send_rate_limit:
    "Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos e tente de novo.",
  over_request_rate_limit:
    "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.",
  email_address_invalid: "Informe um e-mail válido.",
  validation_failed: "Revise os dados informados.",
  signup_disabled: "O cadastro de novas contas está desativado no momento.",
  otp_expired: "O link expirou ou já foi usado. Solicite um novo.",
  flow_state_expired: "O link expirou. Solicite um novo.",
  flow_state_not_found: "O link não é mais válido. Solicite um novo.",
  session_not_found: "Sua sessão terminou. Entre novamente.",
  refresh_token_not_found: "Sua sessão terminou. Entre novamente.",
  user_not_found: "Sua sessão terminou. Entre novamente.",
  reauthentication_needed: "Por segurança, entre novamente para alterar a senha.",
} as const;
const MESSAGE_BY_CODE: Readonly<Record<string, string | undefined>> = MESSAGES;

/** Traduz erros do Supabase Auth sem expor mensagens técnicas ao usuário. */
export function authErrorMessage(
  error: AuthErrorLike,
  fallback = "Não foi possível concluir agora. Tente novamente.",
): string {
  if (!error) return fallback;
  const code = typeof error.code === "string" ? error.code : "";
  const known = code ? MESSAGE_BY_CODE[code] : undefined;
  if (known) return known;
  const message = typeof error.message === "string" ? error.message.toLowerCase() : "";
  if (message.includes("invalid login credentials")) return MESSAGES.invalid_credentials;
  if (message.includes("email not confirmed")) return MESSAGES.email_not_confirmed;
  if (message.includes("already registered")) return MESSAGES.user_already_exists;
  if (message.includes("password should be") || message.includes("password is too"))
    return MESSAGES.weak_password;
  if (message.includes("rate limit")) return MESSAGES.over_request_rate_limit;
  if (
    message.includes("failed to fetch") ||
    message.includes("network") ||
    error.name === "AuthRetryableFetchError"
  )
    return "Sem conexão com o servidor de autenticação. Verifique sua internet.";
  return fallback;
}

export function isEmailNotConfirmed(error: AuthErrorLike): boolean {
  return authErrorMessage(error, "") === MESSAGES.email_not_confirmed;
}

/** Validação de cadastro/redefinição antes de chamar o Supabase. */
export function passwordProblem(password: string, confirmation?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (password.length > 72) return "A senha pode ter no máximo 72 caracteres.";
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Use letras e números na senha.";
  if (confirmation !== undefined && password !== confirmation) return "As senhas não coincidem.";
  return null;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Erros que o Supabase devolve no fragmento/consulta de um link de e-mail
 * (ex.: `#error=access_denied&error_code=otp_expired`).
 */
export function linkErrorFromUrl(href: string): string | null {
  try {
    const url = new URL(href);
    const params = new URLSearchParams(url.hash.replace(/^#/, ""));
    const query = url.searchParams;
    const code = params.get("error_code") ?? query.get("error_code");
    const error = params.get("error") ?? query.get("error");
    if (!code && !error) return null;
    return authErrorMessage(
      { code: code ?? undefined },
      "Não foi possível validar o link. Solicite um novo.",
    );
  } catch {
    return null;
  }
}

/** O botão Google só aparece quando o OAuth do Supabase foi configurado e confirmado. */
export function googleSignInEnabled(flag: unknown): boolean {
  return flag === "true";
}

/** Falha de sessão vinda de uma server function protegida por requireSupabaseAuth. */
export function isUnauthorizedError(detail: unknown): boolean {
  const text = detail instanceof Error ? detail.message : typeof detail === "string" ? detail : "";
  return /unauthori[sz]ed/i.test(text);
}
