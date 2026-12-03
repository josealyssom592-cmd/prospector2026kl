import { describe, expect, it } from "vitest";
import {
  deriveCursorKey,
  searchCriteriaHash,
  signSearchCursor,
  verifySearchCursor,
} from "./search-cursor.server";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

async function setup() {
  const key = await deriveCursorKey("test-server-secret");
  const q = await searchCriteriaHash({
    country: "BR",
    category: "Barbearia",
    city: "Londrina",
    state: "PR",
  });
  const token = await signSearchCursor(
    { v: 1, u: USER, q, o: 100, lat: -23.3, lon: -51.16, exp: Date.now() + 60_000 },
    key,
  );
  return { key, q, token };
}

describe("cursor de continuação assinado", () => {
  it("aceita a continuação da mesma pesquisa do mesmo usuário e devolve offset e centro", async () => {
    const { key, q, token } = await setup();
    const check = await verifySearchCursor(token, key, { userId: USER, queryHash: q });
    expect(check.ok && check.payload.o).toBe(100);
    expect(check.ok && check.payload.lat).toBe(-23.3);
  });

  it("recusa outro usuário, outra pesquisa (outra cidade) e cursor adulterado", async () => {
    const { key, q, token } = await setup();
    expect(await verifySearchCursor(token, key, { userId: OTHER, queryHash: q })).toEqual({
      ok: false,
      reason: "usuario",
    });
    const otherCity = await searchCriteriaHash({
      country: "BR",
      category: "Barbearia",
      city: "Ibiporã",
      state: "PR",
    });
    expect(await verifySearchCursor(token, key, { userId: USER, queryHash: otherCity })).toEqual({
      ok: false,
      reason: "pesquisa",
    });
    const [body, sig] = token.split(".");
    const forged = `${body!.slice(0, -2)}AA.${sig}`;
    expect((await verifySearchCursor(forged, key, { userId: USER, queryHash: q })).ok).toBe(false);
  });

  it("recusa cursor expirado e chave diferente", async () => {
    const { key, q, token } = await setup();
    expect(
      await verifySearchCursor(token, key, {
        userId: USER,
        queryHash: q,
        now: Date.now() + 120_000,
      }),
    ).toEqual({ ok: false, reason: "expirado" });
    const otherKey = await deriveCursorKey("outro-segredo");
    expect(await verifySearchCursor(token, otherKey, { userId: USER, queryHash: q })).toEqual({
      ok: false,
      reason: "assinatura",
    });
  });

  it("trata mesma categoria + mesma cidade como a mesma pesquisa, ignorando caixa e espaços", async () => {
    const a = await searchCriteriaHash({
      country: "br",
      category: " Barbearia ",
      city: "londrina",
      state: "PR",
    });
    const b = await searchCriteriaHash({
      country: "BR",
      category: "barbearia",
      city: "Londrina",
      state: "pr",
    });
    expect(a).toBe(b);
  });
});
