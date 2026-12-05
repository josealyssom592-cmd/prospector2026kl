/**
 * Banco em memória que imita o PostgREST + RLS para os testes da persistência:
 * chaves primárias, upsert, unicidade da carteira, exclusão em cascata e, quando
 * `session` é informado, isolamento por usuário (user_id = sessão atual).
 * Dados SIMULADOS, usados somente em testes.
 */
import type { Business, Lead } from "@/types";
import { emptyCloudData, type CloudData } from "../model";
import type { CloudClient, CloudQuery } from "../repository";

export const A = "user-a";
export const B = "user-b";

const PK: Record<string, string[]> = {
  prospector_leads: ["user_id", "id"],
  prospector_lead_history: ["user_id", "lead_id", "id"],
  prospector_follow_ups: ["user_id", "id"],
  prospector_sales: ["user_id", "id"],
  prospector_saved_searches: ["user_id", "id"],
  prospector_activities: ["user_id", "id"],
  prospector_contacted_marks: ["user_id", "fingerprint"],
  prospecting_preferences: ["user_id"],
};
export type Row = Record<string, unknown>;
type DbError = { code: string; message: string };
export type FakeDbOptions = {
  /** Usuário do JWT atual; null = sessão expirada (papel anônimo). Ausente = sem RLS. */
  session?: { user: string | null };
  /** Recusa linhas específicas (ex.: valor fora do domínio). */
  reject?: (table: string, row: Row) => DbError | null;
  /** Executado antes de cada requisição (permite segurar uma requisição "em voo"). */
  before?: (table: string, op: "select" | "upsert" | "delete") => Promise<void>;
  /** Falha de rede simulada. */
  offline?: () => boolean;
  /** Resposta de erro arbitrária do servidor (status HTTP + corpo PostgREST), antes de executar. */
  respond?: (
    table: string,
    op: "select" | "upsert" | "delete",
    rows: Row[],
  ) => { code?: string; message: string; status: number } | null;
};

export function fakeDb(options: FakeDbOptions = {}) {
  const tables = new Map<string, Row[]>(Object.keys(PK).map((t) => [t, []]));
  const log: { table: string; op: string }[] = [];
  const client: CloudClient = {
    from(table: string) {
      const rows = tables.get(table)!;
      const filters: ((r: Row) => boolean)[] = [];
      let op: "select" | "upsert" | "delete" = "select";
      let payload: Row[] = [];
      let ignore = false;
      let single = false;
      let range: [number, number] | null = null;
      const orders: [string, boolean][] = [];
      const visible = (r: Row) => !options.session || r["user_id"] === options.session.user;
      const execute = (): { data: unknown; error: unknown; status?: number } => {
        log.push({ table, op });
        if (options.offline?.()) throw new TypeError("Failed to fetch");
        const forced = options.respond?.(table, op, payload);
        if (forced) {
          const { status, ...error } = forced;
          return { data: null, error, status };
        }
        if (options.session && options.session.user === null && op !== "select")
          return {
            data: null,
            error: { code: "42501", message: `permission denied for table ${table}` },
            status: 401,
          };
        if (op === "delete") {
          const keep = rows.filter((r) => !(visible(r) && filters.every((f) => f(r))));
          const removed = rows.length - keep.length;
          rows.splice(0, rows.length, ...keep);
          // Cascata: histórico e follow-ups de leads excluídos.
          if (table === "prospector_leads" && removed) {
            const ids = new Set(rows.map((r) => `${r["user_id"]}:${r["id"]}`));
            for (const child of ["prospector_lead_history", "prospector_follow_ups"]) {
              const list = tables.get(child)!;
              list.splice(
                0,
                list.length,
                ...list.filter((r) => ids.has(`${r["user_id"]}:${r["lead_id"]}`)),
              );
            }
          }
          return { data: null, error: null };
        }
        if (op === "upsert") {
          // Um lote é atômico: qualquer linha recusada recusa o lote inteiro.
          for (const row of payload) {
            if (options.session && row["user_id"] !== options.session.user)
              return {
                data: null,
                error: { code: "42501", message: "new row violates row-level security policy" },
              };
            const rejected = options.reject?.(table, row);
            if (rejected) return { data: null, error: rejected };
            if (table === "prospector_leads") {
              const pk = PK[table]!;
              const clash = rows.find(
                (r) =>
                  !pk.every((c) => r[c] === row[c]) &&
                  r["user_id"] === row["user_id"] &&
                  ((row["source_key"] && r["source_key"] === row["source_key"]) ||
                    (row["address_key"] && r["address_key"] === row["address_key"])),
              );
              if (clash) return { data: null, error: { code: "23505", message: "duplicate key" } };
            }
            if (table === "prospector_lead_history" || table === "prospector_follow_ups") {
              const parent = tables
                .get("prospector_leads")!
                .some((r) => r["user_id"] === row["user_id"] && r["id"] === row["lead_id"]);
              if (!parent)
                return { data: null, error: { code: "23503", message: "foreign key violation" } };
            }
          }
          for (const row of payload) {
            const pk = PK[table]!;
            const index = rows.findIndex((r) => pk.every((c) => r[c] === row[c]));
            if (index >= 0) {
              if (!ignore) rows[index] = { ...rows[index], ...structuredClone(row) };
            } else
              rows.push({
                created_at: new Date(Date.now() + rows.length).toISOString(),
                ...structuredClone(row),
              });
          }
          return { data: null, error: null };
        }
        let out = rows.filter((r) => visible(r) && filters.every((f) => f(r)));
        for (const [column, asc] of [...orders].reverse())
          out = [...out].sort((x, y) => {
            const a = x[column] as string | number;
            const b = y[column] as string | number;
            return (a < b ? -1 : a > b ? 1 : 0) * (asc ? 1 : -1);
          });
        if (range) out = out.slice(range[0], range[1] + 1);
        return {
          data: single ? (out[0] ? structuredClone(out[0]) : null) : structuredClone(out),
          error: null,
        };
      };
      const q: CloudQuery = {
        select: () => q,
        eq: (c, v) => (filters.push((r) => r[c] === v), q),
        in: (c, vs) => (filters.push((r) => vs.includes(r[c])), q),
        order: (c, o) => (orders.push([c, o?.ascending !== false]), q),
        range: (from, to) => ((range = [from, to]), q),
        upsert: (data, o) => (
          (op = "upsert"),
          (payload = (Array.isArray(data) ? data : [data]) as Row[]),
          (ignore = !!o?.ignoreDuplicates),
          q
        ),
        delete: () => ((op = "delete"), q),
        maybeSingle: () => ((single = true), q),
        then: (resolve, reject) =>
          (options.before ? options.before(table, op) : Promise.resolve())
            .then(() => execute())
            .then(resolve, reject),
      };
      return q;
    },
  };
  return { client, tables, log, requests: () => log.length };
}

export const business = (id: string, name: string, address: string): Business => ({
  id,
  externalId: id,
  placeId: id,
  source: "TomTom",
  sourceUrl: null,
  mapsUrl: null,
  name,
  category: "Barbearia",
  street: null,
  houseNumber: null,
  neighborhood: null,
  city: "Londrina",
  state: "PR",
  postalCode: null,
  address,
  phone: "4333334444",
  website: null,
  socialUrl: null,
  instagram: null,
  country: "BR",
  email: null,
  openingHours: null,
  latitude: -23.3,
  longitude: -51.16,
  rating: 4.5,
  reviews: 12,
  photoRefs: [],
  photoAttributions: [],
  score: 70,
  scoreFactors: [{ label: "Sem site", points: 30 }],
});

export const lead = (
  id: string,
  name: string,
  address: string,
  patch: Partial<Lead> = {},
): Lead => ({
  ...business(id, name, address),
  status: "novo",
  savedAt: "03/12/2026, 10:00",
  notes: "",
  lastContact: null,
  nextFollowUp: null,
  history: [{ id: `${id}-h1`, date: "03/12/2026, 10:00", label: "Lead salvo a partir do TomTom" }],
  ...patch,
});

export function sample(): CloudData {
  return {
    ...emptyCloudData(),
    leads: [
      lead("t2", "Studio Navalha", "Rua Goiás, 45", {
        savedAt: "03/12/2026, 11:00",
        status: "interessado",
        notes: "Pediu orçamento",
        favorite: true,
        tags: ["quente"],
      }),
      lead("t1", "Barbearia Centro", "Rua Sergipe, 100"),
    ],
    followUps: [
      {
        id: "f1",
        leadId: "t2",
        date: "2026-12-10",
        time: "09:00",
        label: "Enviar proposta",
        done: false,
      },
    ],
    sales: [
      {
        id: "s1",
        clientName: "Studio Navalha",
        leadId: "t2",
        service: "Site",
        totalValue: 1500,
        receivedValue: 500,
        saleDate: "2026-12-03",
        status: "pagamento_pendente",
        notes: "",
        createdAt: "2026-12-03T13:00:00.000Z",
        updatedAt: "2026-12-03T13:00:00.000Z",
      },
    ],
    savedSearches: [
      {
        id: "q1",
        category: "Barbearia",
        city: "Londrina",
        state: "PR",
        country: "BR",
        query: "Barbearia em Londrina",
        at: "03/12/2026, 09:00",
        results: 20,
      },
    ],
    activities: [
      { id: "a1", label: "Lead salvo", lead: "Studio Navalha", at: "03/12/2026, 11:00" },
    ],
    monthlySalesGoal: 5000,
    profile: { personalName: "Ana", companyName: "Ana Sites" },
    emails: { t1: "contato@barbearia.test" },
    templates: {
      overrides: { curta: { first: "Olá {empresa}" } },
      custom: [{ id: "c1", title: "Meu", first: "Oi", second: "Tchau" }],
    },
    contacted: ["id:t2", "tel:4333334444"],
  };
}

/** localStorage em memória compartilhável entre "abas". */
export function memoryStorage(entries: Record<string, string> = {}) {
  return {
    entries,
    getItem: (key: string) => (key in entries ? entries[key]! : null),
    setItem: (key: string, value: string) => {
      entries[key] = value;
    },
    removeItem: (key: string) => {
      delete entries[key];
    },
  };
}
