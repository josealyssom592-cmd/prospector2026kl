import { describe, expect, it } from "vitest";
import { CSP_DIRECTIVES, SECURITY_HEADERS, cspFor, withSecurityHeaders } from "./server";
import { createCspNonce, currentCspNonce } from "./lib/csp-nonce";

const csp = SECURITY_HEADERS["Content-Security-Policy"] ?? "";
const directive = (name: string) => CSP_DIRECTIVES.find((d) => d.startsWith(`${name} `)) ?? "";

describe("CSP aplicada", () => {
  it("está em modo de bloqueio, não só relatório", () => {
    expect(csp).toBe(CSP_DIRECTIVES.join("; "));
    expect(SECURITY_HEADERS["Content-Security-Policy-Report-Only"]).toBeUndefined();
  });
  it("nunca usa unsafe-eval nem curinga solto", () => {
    expect(csp).not.toContain("unsafe-eval");
    for (const d of CSP_DIRECTIVES) expect(d.split(" ").slice(1)).not.toContain("*");
  });
  it("mantém as proteções estruturais", () => {
    expect(directive("default-src")).toBe("default-src 'self'");
    expect(directive("object-src")).toBe("object-src 'none'");
    expect(directive("frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive("base-uri")).toBe("base-uri 'self'");
    expect(directive("form-action")).toBe("form-action 'self'");
  });
  it("scripts só do próprio site ou com o nonce da requisição, sem unsafe-inline", () => {
    expect(directive("script-src")).toBe("script-src 'self' 'nonce-NONCE'");
    expect(cspFor("abc")).toContain("script-src 'self' 'nonce-abc'");
    expect(cspFor("abc")).not.toMatch(/script-src[^;]*unsafe-inline/);
  });
  it("cada resposta recebe um nonce novo e imprevisível", () => {
    const a = createCspNonce(), b = createCspNonce();
    expect(a).not.toBe(b);
    expect(atob(a)).toHaveLength(16);
    const csp1 = withSecurityHeaders(new Response("x")).headers.get("Content-Security-Policy") ?? "";
    const csp2 = withSecurityHeaders(new Response("x")).headers.get("Content-Security-Policy") ?? "";
    expect(csp1).not.toContain("NONCE");
    expect(csp1).not.toBe(csp2);
    expect(withSecurityHeaders(new Response("x"), "fixo").headers.get("Content-Security-Policy")).toContain("'nonce-fixo'");
  });
  it("fora de uma requisição não há nonce (navegador lê a meta csp-nonce)", () => {
    expect(currentCspNonce()).toBeUndefined();
  });
  it("libera apenas as origens externas usadas: Supabase, TomTom e Google Fonts", () => {
    expect(directive("connect-src")).toBe("connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.tomtom.com");
    expect(directive("font-src")).toContain("https://fonts.gstatic.com");
    expect(directive("style-src")).toContain("https://fonts.googleapis.com");
    expect(csp).not.toMatch(/google\.com\/maps|mapbox|googleapis\.com\/maps/);
  });
});
