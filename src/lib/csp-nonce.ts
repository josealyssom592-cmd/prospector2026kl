/**
 * Nonce da CSP por requisição. O servidor (src/server.ts) abre um contexto assíncrono por
 * requisição e o router lê o nonce daqui durante o SSR; no navegador o TanStack Router lê a
 * meta `csp-nonce`. Sem imports de Node para o módulo poder entrar no bundle do cliente.
 */
type NonceStore = { getStore: () => { nonce: string } | undefined };
const KEY = "__prospectorCspNonceStore";

export function setCspNonceStore(store: NonceStore) {
  (globalThis as Record<string, unknown>)[KEY] = store;
}

export function currentCspNonce(): string | undefined {
  if (typeof window !== "undefined") return undefined;
  return ((globalThis as Record<string, unknown>)[KEY] as NonceStore | undefined)?.getStore()?.nonce;
}

/** 128 bits aleatórios em base64, como recomenda a especificação de CSP. */
export function createCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
