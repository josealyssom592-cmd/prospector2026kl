/**
 * Cursor de continuação assinado pelo servidor.
 *
 * Uma pesquisa nova consome uma unidade; as páginas seguintes da MESMA pesquisa
 * usam este cursor e não consomem outra. O cursor é ligado ao usuário autenticado
 * e aos critérios da busca, e expira — o navegador não consegue forjá-lo, trocar
 * de usuário nem reaproveitá-lo para outra pesquisa.
 */

export type SearchCursorPayload = {
  v: 1;
  /** ID do usuário verificado no servidor (claims.sub). */
  u: string;
  /** Hash dos critérios da pesquisa. */
  q: string;
  /** Próximo offset da Search API. */
  o: number;
  /** Índice da área (cidade) atual numa pesquisa por estado/localidades. */
  a?: number;
  /** Centro geocodificado na primeira página (evita geocodificar de novo). */
  lat?: number;
  lon?: number;
  /** Expiração em epoch ms. */
  exp: number;
};

export const SEARCH_CURSOR_TTL_MS = 6 * 60 * 60 * 1000;

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmac(key: Uint8Array | string, message: string): Promise<Uint8Array> {
  // Cópia em ArrayBuffer próprio: o TypeScript 5.9 exige BufferSource sem SharedArrayBuffer.
  const raw = new Uint8Array(typeof key === "string" ? encoder.encode(key) : key);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    raw,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message)));
}

/** Deriva uma chave própria para cursores, separada do segredo de origem. */
export async function deriveCursorKey(serverSecret: string): Promise<Uint8Array> {
  if (!serverSecret) throw new Error("Segredo do servidor ausente.");
  return hmac(serverSecret, "prospector:search-cursor:v1");
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}

/** Hash estável dos critérios que definem "a mesma pesquisa". */
export async function searchCriteriaHash(criteria: {
  country?: string | undefined;
  category: string;
  city?: string | undefined;
  state?: string | undefined;
  term?: string | undefined;
  limit?: number | undefined;
  locations?: readonly string[] | undefined;
}): Promise<string> {
  const identity = JSON.stringify([
    (criteria.country ?? "").toUpperCase(),
    criteria.category.trim().toLowerCase(),
    (criteria.city ?? "").trim().toLowerCase(),
    (criteria.state ?? "").trim().toLowerCase(),
    (criteria.term ?? "").trim().toLowerCase(),
    criteria.limit ?? 100,
    // Só entra no hash quando existe: pesquisas sem localidades mantêm a mesma identidade.
    ...(criteria.locations?.length ? [criteria.locations.map((l) => l.trim().toLowerCase())] : []),
  ]);
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(identity));
  return toBase64Url(new Uint8Array(digest)).slice(0, 32);
}

export async function signSearchCursor(
  payload: SearchCursorPayload,
  key: Uint8Array,
): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = toBase64Url(await hmac(key, body));
  return `${body}.${signature}`;
}

export type CursorCheck =
  | { ok: true; payload: SearchCursorPayload }
  | { ok: false; reason: "formato" | "assinatura" | "expirado" | "usuario" | "pesquisa" };

export async function verifySearchCursor(
  token: string,
  key: Uint8Array,
  expected: { userId: string; queryHash: string; now?: number },
): Promise<CursorCheck> {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: "formato" };
  const [body, signature] = parts as [string, string];
  let given: Uint8Array;
  try {
    given = fromBase64Url(signature);
  } catch {
    return { ok: false, reason: "formato" };
  }
  if (!constantTimeEqual(given, await hmac(key, body))) return { ok: false, reason: "assinatura" };
  let payload: SearchCursorPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as SearchCursorPayload;
  } catch {
    return { ok: false, reason: "formato" };
  }
  if (
    payload.v !== 1 ||
    typeof payload.o !== "number" ||
    !Number.isInteger(payload.o) ||
    payload.o < 0 ||
    (payload.a !== undefined && (!Number.isInteger(payload.a) || payload.a < 0 || payload.a > 50)) ||
    typeof payload.exp !== "number"
  )
    return { ok: false, reason: "formato" };
  if ((expected.now ?? Date.now()) > payload.exp) return { ok: false, reason: "expirado" };
  if (payload.u !== expected.userId) return { ok: false, reason: "usuario" };
  if (payload.q !== expected.queryHash) return { ok: false, reason: "pesquisa" };
  return { ok: true, payload };
}
