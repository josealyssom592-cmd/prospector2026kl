/**
 * RLS real da migração 0008 num PostgreSQL embutido (PGlite), nunca no banco remoto.
 * Executar: PROSPECTOR_PGLITE=<caminho do pacote @electric-sql/pglite> npx vitest run src/features/cloud
 * Sem a variável, a suíte é ignorada (o pacote não é dependência do projeto).
 */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const modulePath = process.env["PROSPECTOR_PGLITE"];
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";

type Db = {
  exec: (sql: string) => Promise<unknown>;
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; affectedRows?: number }>;
  close: () => Promise<void>;
};

describe.skipIf(!modulePath)("RLS da persistência em nuvem (PGlite)", () => {
  let db: Db;

  const as = async <T,>(user: string | null, fn: () => Promise<T>): Promise<T> => {
    await db.exec(user ? "SET ROLE authenticated" : "SET ROLE anon");
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
    try {
      return await fn();
    } finally {
      await db.exec("RESET ROLE");
    }
  };
  const code = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      return "ok";
    } catch (error) {
      return (error as { code?: string }).code ?? "erro";
    }
  };
  const lead = (user: string, id: string, source: string | null, address: string | null) =>
    db.query(
      `INSERT INTO public.prospector_leads (user_id, id, status, saved_at, source_key, address_key, business)
       VALUES ($1, $2, 'novo', '03/12/2026 10:00', $3, $4, '{"name":"Teste"}')`,
      [user, id, source, address],
    );

  beforeAll(async () => {
    const mod = (await import(pathToFileURL(modulePath!).href)) as { PGlite: new () => Db };
    db = new mod.PGlite();
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
      INSERT INTO auth.users VALUES ('${A}'), ('${B}');`);
    for (const file of ["0001_prospecting_preferences", "0004_merge_country_preferences_atomically", "0008_cloud_persistence"]) {
      await db.exec(await readFile(`drizzle/migrations/${file}.sql`, "utf8"));
    }
    await as(A, async () => {
      await lead(A, "a1", "id:tt-1", "na:barbeariacentro|ruasergipe100");
      await db.query(`INSERT INTO public.prospector_lead_history (user_id, lead_id, id, seq, label, occurred_at) VALUES ($1,'a1','h1',0,'Lead salvo','03/12/2026')`, [A]);
      await db.query(`INSERT INTO public.prospector_follow_ups (user_id, id, lead_id, due_date, label) VALUES ($1,'f1','a1','2026-12-10','Ligar')`, [A]);
      await db.query(`INSERT INTO public.prospector_sales (user_id, id, client_name, service, total_value, received_value, sale_date, status) VALUES ($1,'s1','Cliente','Site',1500,500,'2026-12-03','fechada')`, [A]);
      await db.query(`INSERT INTO public.prospector_saved_searches (user_id, id, position, searched_at, payload) VALUES ($1,'q1',0,'03/12/2026','{"category":"Barbearia"}')`, [A]);
      await db.query(`INSERT INTO public.prospector_activities (user_id, id, position, label, lead_name, occurred_at) VALUES ($1,'act1',0,'Lead salvo','Teste','03/12/2026')`, [A]);
      await db.query(`INSERT INTO public.prospector_contacted_marks (user_id, fingerprint) VALUES ($1,'id:tt-1')`, [A]);
      await db.query(`INSERT INTO public.prospecting_preferences (user_id, profile, monthly_sales_goal) VALUES ($1,'{"personalName":"Ana"}',3000)`, [A]);
    });
  });
  afterAll(async () => {
    await db?.close();
  });

  const tables = ["prospector_leads", "prospector_lead_history", "prospector_follow_ups", "prospector_sales", "prospector_saved_searches", "prospector_activities", "prospector_contacted_marks", "prospecting_preferences"];

  it("o dono lê todas as próprias linhas", async () => {
    for (const table of tables) {
      const { rows } = await as(A, () => db.query(`SELECT count(*)::int AS n FROM public.${table}`));
      expect(rows[0]?.["n"], table).toBe(1);
    }
  });

  it("outra conta não enxerga nada", async () => {
    for (const table of tables) {
      const { rows } = await as(B, () => db.query(`SELECT count(*)::int AS n FROM public.${table}`));
      expect(rows[0]?.["n"], table).toBe(0);
    }
  });

  it("outra conta não altera nem exclui dados alheios", async () => {
    await as(B, async () => {
      await db.query(`UPDATE public.prospector_leads SET notes = 'invadido' WHERE id = 'a1'`);
      await db.query(`DELETE FROM public.prospector_leads WHERE id = 'a1'`);
      await db.query(`UPDATE public.prospecting_preferences SET monthly_sales_goal = 1`);
      await db.query(`DELETE FROM public.prospector_sales`);
    });
    const { rows } = await as(A, () => db.query(`SELECT notes FROM public.prospector_leads WHERE id = 'a1'`));
    expect(rows).toEqual([{ notes: "" }]);
    const prefs = await as(A, () => db.query(`SELECT monthly_sales_goal::int AS goal FROM public.prospecting_preferences`));
    expect(prefs.rows[0]?.["goal"]).toBe(3000);
    const sales = await as(A, () => db.query(`SELECT count(*)::int AS n FROM public.prospector_sales`));
    expect(sales.rows[0]?.["n"]).toBe(1);
  });

  it("não é possível gravar linhas em nome de outra conta", async () => {
    expect(await as(B, () => code(() => lead(A, "b-fake", null, null)))).toBe("42501");
    await as(B, () => lead(B, "b0", null, null));
    expect(await as(B, () => code(() => db.query(`UPDATE public.prospector_leads SET user_id = $1 WHERE id = 'b0'`, [A])))).toBe("42501");
    expect(await as(B, () => code(() => db.query(`INSERT INTO public.prospector_contacted_marks (user_id, fingerprint) VALUES ($1, 'x')`, [A])))).toBe("42501");
  });

  it("histórico e follow-up só apontam para leads da própria conta", async () => {
    const history = await as(B, () =>
      code(() => db.query(`INSERT INTO public.prospector_lead_history (user_id, lead_id, id, seq, label, occurred_at) VALUES ($1,'a1','x',0,'x','x')`, [B])),
    );
    expect(history).toBe("23503");
    const followUp = await as(B, () =>
      code(() => db.query(`INSERT INTO public.prospector_follow_ups (user_id, id, lead_id, due_date, label) VALUES ($1,'x','a1','2026-12-10','x')`, [B])),
    );
    expect(followUp).toBe("23503");
  });

  it("user_id assume auth.uid() quando omitido", async () => {
    await as(B, () => db.query(`INSERT INTO public.prospector_contacted_marks (fingerprint) VALUES ('id:tt-9')`));
    const { rows } = await as(B, () => db.query(`SELECT user_id FROM public.prospector_contacted_marks`));
    expect(rows).toEqual([{ user_id: B }]);
  });

  it("a mesma empresa não entra duas vezes na carteira, mas pode estar em contas diferentes", async () => {
    expect(await as(A, () => code(() => lead(A, "a2", "id:tt-1", null)))).toBe("23505");
    expect(await as(A, () => code(() => lead(A, "a3", null, "na:barbeariacentro|ruasergipe100")))).toBe("23505");
    expect(await as(A, () => code(() => lead(A, "a4", "id:tt-2", "na:barbeariacentro|avhigienopolis900")))).toBe("ok");
    expect(await as(B, () => code(() => lead(B, "b1", "id:tt-1", "na:barbeariacentro|ruasergipe100")))).toBe("ok");
  });

  it("valores fora do domínio são recusados pelo banco", async () => {
    const invalid = await as(A, () => code(() => db.query(`UPDATE public.prospector_leads SET status = 'ganho' WHERE id = 'a1'`)));
    expect(invalid).toBe("23514");
    const negative = await as(A, () => code(() => db.query(`UPDATE public.prospector_sales SET total_value = -1`)));
    expect(negative).toBe("23514");
  });

  it("visitante sem login não tem acesso", async () => {
    for (const table of tables.filter((t) => t !== "prospecting_preferences")) {
      expect(await as(null, () => code(() => db.query(`SELECT 1 FROM public.${table}`))), table).toBe("42501");
    }
  });

  it("excluir o lead remove histórico e follow-ups dele", async () => {
    await as(A, () => db.query(`DELETE FROM public.prospector_leads WHERE id = 'a1'`));
    const { rows } = await as(A, () =>
      db.query(`SELECT (SELECT count(*) FROM public.prospector_lead_history)::int AS h, (SELECT count(*) FROM public.prospector_follow_ups)::int AS f`),
    );
    expect(rows[0]).toEqual({ h: 0, f: 0 });
  });
});
