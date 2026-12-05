import "./lib/error-capture";

import { AsyncLocalStorage } from "node:async_hooks";
import { createCspNonce, setCspNonceStore } from "./lib/csp-nonce";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

const nonceStore = new AsyncLocalStorage<{ nonce: string }>();
setCspNonceStore(nonceStore);

/** Diretivas da CSP aplicada; testadas em src/server-csp.test.ts. `NONCE` é trocado por requisição. */
export const CSP_DIRECTIVES = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "form-action 'self'",
  "script-src 'self' 'nonce-NONCE'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.tomtom.com",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "manifest-src 'self'",
];

/** Cabeçalhos de segurança aplicados a todas as respostas (sem sobrescrever os já definidos). */
export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  // CSP aplicada (bloqueio). Exceções documentadas em docs/PRODUCTION-READINESS.md (CSP):
  // - script-src: sem 'unsafe-inline'; scripts inline do SSR levam o nonce desta requisição.
  // - style-src 'unsafe-inline': atributos style do React/Radix e do mapa (não executa código).
  // - img-src https:: fotos de empresas vêm de URLs externas variáveis do provedor.
  // Sem 'unsafe-eval' e sem curingas '*' soltos.
  "Content-Security-Policy": CSP_DIRECTIVES.join("; "),
};

export function cspFor(nonce: string): string {
  return CSP_DIRECTIVES.join("; ").replace("NONCE", nonce);
}

export function withSecurityHeaders(response: Response, nonce: string = createCspNonce()): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (headers.has(name)) continue;
    headers.set(name, name === "Content-Security-Policy" ? cspFor(nonce) : value);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const nonce = createCspNonce();
    try {
      const handler = await getServerEntry();
      const response = await nonceStore.run({ nonce }, () => handler.fetch(request, env, ctx));
      return withSecurityHeaders(await normalizeCatastrophicSsrResponse(response), nonce);
    } catch (error) {
      console.error(error);
      return withSecurityHeaders(new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      }), nonce);
    }
  },
};
