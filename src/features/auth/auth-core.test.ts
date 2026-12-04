import { describe, expect, it } from "vitest";
import {
  AUTH_ROUTES,
  authErrorMessage,
  googleSignInEnabled,
  isEmailNotConfirmed,
  isGuestOnlyPath,
  isPublicPath,
  isUnauthorizedError,
  isValidEmail,
  linkErrorFromUrl,
  passwordProblem,
  safeRedirect,
  signInHref,
} from "./auth-core";

describe("rotas públicas e protegidas", () => {
  it("só as telas de autenticação são públicas", () => {
    for (const path of Object.values(AUTH_ROUTES)) expect(isPublicPath(path)).toBe(true);
    for (const path of [
      "/",
      "/prospeccao",
      "/rapido",
      "/leads",
      "/pipeline",
      "/follow-ups",
      "/oportunidades",
      "/trabalhar-leads",
      "/configuracoes",
    ]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });
  it("normaliza barra final e consulta", () => {
    expect(isPublicPath("/entrar/")).toBe(true);
    expect(isPublicPath("/entrar?redirect=%2Fleads")).toBe(true);
    expect(isPublicPath("/entrarx")).toBe(false);
  });
  it("redefinição de senha não expulsa quem tem a sessão de recuperação", () => {
    expect(isGuestOnlyPath(AUTH_ROUTES.resetPassword)).toBe(false);
    expect(isGuestOnlyPath(AUTH_ROUTES.signIn)).toBe(true);
  });
});

describe("redirecionamento seguro após login", () => {
  it("aceita caminhos internos com consulta", () => {
    expect(safeRedirect("/leads")).toBe("/leads");
    expect(safeRedirect("/prospeccao?categoria=barbearia")).toBe("/prospeccao?categoria=barbearia");
  });
  it("bloqueia destinos externos e laços", () => {
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "leads",
      "/entrar",
      "/cadastro?x=1",
      `/${"a".repeat(600)}`,
      "/ok\u0000x",
      42,
      null,
      undefined,
    ]) {
      expect(safeRedirect(bad)).toBe("/");
    }
  });
  it("monta o link de login preservando o destino", () => {
    expect(signInHref("/leads")).toBe("/entrar?redirect=%2Fleads");
    expect(signInHref("/")).toBe("/entrar");
    expect(signInHref("https://evil.example")).toBe("/entrar");
  });
});

describe("mensagens de erro sem detalhes técnicos", () => {
  it("traduz códigos do Supabase Auth", () => {
    expect(
      authErrorMessage({ code: "invalid_credentials", message: "Invalid login credentials" }),
    ).toBe("E-mail ou senha incorretos.");
    expect(authErrorMessage({ code: "user_already_exists" })).toContain("Já existe uma conta");
    expect(authErrorMessage({ code: "over_email_send_rate_limit" })).toContain("Aguarde");
    expect(authErrorMessage({ code: "otp_expired" })).toContain("expirou");
  });
  it("reconhece mensagens sem código", () => {
    expect(authErrorMessage({ message: "Email not confirmed" })).toContain("Confirme seu e-mail");
    expect(isEmailNotConfirmed({ code: "email_not_confirmed" })).toBe(true);
    expect(
      authErrorMessage({ name: "AuthRetryableFetchError", message: "Failed to fetch" }),
    ).toContain("Sem conexão");
  });
  it("nunca devolve o texto técnico original", () => {
    const technical = "Unauthorized: No authorization header provided";
    expect(authErrorMessage({ message: technical })).not.toContain("Unauthorized");
    expect(
      authErrorMessage({ code: "unexpected_failure", message: "pq: relation does not exist" }),
    ).toBe("Não foi possível concluir agora. Tente novamente.");
  });
  it("identifica falta de sessão vinda do servidor", () => {
    expect(isUnauthorizedError(new Error("Unauthorized: No authorization header provided"))).toBe(
      true,
    );
    expect(isUnauthorizedError("Unauthorized: Invalid token")).toBe(true);
    expect(isUnauthorizedError(new Error("Falha de rede"))).toBe(false);
  });
});

describe("validação de cadastro", () => {
  it("exige senha forte e confirmação igual", () => {
    expect(passwordProblem("abc12")).toContain("pelo menos 8");
    expect(passwordProblem("somenteletras")).toContain("letras e números");
    expect(passwordProblem("senha1234", "senha12345")).toBe("As senhas não coincidem.");
    expect(passwordProblem("senha1234", "senha1234")).toBeNull();
    expect(passwordProblem(`a1${"x".repeat(80)}`)).toContain("72");
  });
  it("valida e-mail", () => {
    expect(isValidEmail("pessoa@empresa.com.br")).toBe(true);
    expect(isValidEmail(" pessoa@empresa.com ")).toBe(true);
    expect(isValidEmail("pessoa@empresa")).toBe(false);
  });
});

describe("links de e-mail e Google", () => {
  it("lê erros do fragmento e da consulta", () => {
    expect(
      linkErrorFromUrl(
        "http://127.0.0.1:8080/entrar#error=access_denied&error_code=otp_expired&error_description=x",
      ),
    ).toContain("expirou");
    expect(linkErrorFromUrl("http://127.0.0.1:8080/redefinir-senha?error=server_error")).toContain(
      "Solicite um novo",
    );
    expect(linkErrorFromUrl("http://127.0.0.1:8080/entrar")).toBeNull();
  });
  it("Google só aparece com configuração confirmada", () => {
    expect(googleSignInEnabled(undefined)).toBe(false);
    expect(googleSignInEnabled("1")).toBe(false);
    expect(googleSignInEnabled("true")).toBe(true);
  });
});
