/**
 * Riscos de perda de dados na sincronização (H1 abas, H2 troca de sessão, H3 linha recusada),
 * com banco em memória que imita PostgREST + RLS. Nenhum serviço externo é chamado.
 */
import { describe, expect, it } from "vitest";
import {
  A,
  B,
  fakeDb,
  lead,
  memoryStorage,
  sample,
  type FakeDbOptions,
} from "./__fixtures__/fake-db";
import { legacySnapshotKey, localStateKey, readLocalState } from "./local-state";
import { emptyCloudData, type CloudData } from "./model";
import { planSync } from "./plan";
import { applyPlan, classifyCloudError } from "./repository";
import { CloudSyncEngine, type SyncStatus } from "./sync-engine";

type Storage = ReturnType<typeof memoryStorage>;
type Db = ReturnType<typeof fakeDb>;

function harness(db: Db, storage: Storage, userId: string, session: { user: string | null }) {
  const timers = new Set<{ fn: () => void; ms: number }>();
  const state = {
    data: emptyCloudData() as CloudData,
    writes: 0,
    statuses: [] as [SyncStatus, number][],
    notes: [] as string[],
  };
  const engine = new CloudSyncEngine({
    userId,
    client: db.client,
    storage,
    sessionUserId: async () => session.user,
    read: () => state.data,
    write: (data) => {
      state.data = structuredClone(data);
      state.writes++;
    },
    onStatus: (status, held) => state.statuses.push([status, held]),
    onRemoteLoaded: () => {},
    notify: (message) => state.notes.push(message),
    setTimer: (fn, ms) => {
      const timer = { fn, ms };
      timers.add(timer);
      return timer;
    },
    clearTimer: (handle) => timers.delete(handle as { fn: () => void; ms: number }),
  });
  return {
    engine,
    state,
    edit(change: (data: CloudData) => void) {
      const next = structuredClone(state.data);
      change(next);
      state.data = next;
      engine.noteLocalChange();
    },
    /** Dispara os temporizadores pendentes e espera a fila de envio terminar. */
    async flush() {
      const due = [...timers];
      timers.clear();
      for (const timer of due) timer.fn();
      await engine.sync();
    },
    pendingTimers: () => timers.size,
    lastStatus: () => state.statuses.at(-1),
  };
}

async function seededDb(options: Omit<FakeDbOptions, "session"> = {}) {
  const session = { user: A as string | null };
  const db = fakeDb({ ...options, session });
  await applyPlan(db.client, A, planSync(A, null, sample()));
  return { db, session };
}

const leadIds = (db: Db, userId = A) =>
  db.tables
    .get("prospector_leads")!
    .filter((r) => r["user_id"] === userId)
    .map((r) => String(r["id"]))
    .sort();
const writesSince = (db: Db, from: number) => db.log.slice(from).filter((e) => e.op !== "select");
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("H1 — cópia local coerente e abas diferentes", () => {
  it("aba desatualizada não apaga o lead salvo pela outra aba", async () => {
    const { db, session } = await seededDb();
    const storage = memoryStorage();
    const tabA = harness(db, storage, A, session);
    const tabB = harness(db, storage, A, session);
    tabA.engine.restoreCache();
    expect(await tabA.engine.connect()).toBe("cloud");
    tabB.engine.restoreCache();
    expect(await tabB.engine.connect()).toBe("cloud");

    tabA.edit((d) => d.leads.unshift(lead("t3", "Corte Fino", "Rua Pará, 12")));
    await tabA.engine.sync();
    expect(leadIds(db)).toEqual(["t1", "t2", "t3"]);

    // Aba B (sem t3) muda só a seleção: a cópia da conta é gravada de novo, sem mudanças.
    const before = db.log.length;
    tabB.edit(() => {});
    await tabB.engine.sync();
    expect(writesSince(db, before)).toEqual([]);

    // Aba B edita outro lead sem conhecer t3: só esse lead é enviado.
    tabB.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Editado na aba B";
    });
    await tabB.engine.sync();
    expect(leadIds(db)).toEqual(["t1", "t2", "t3"]);

    // Recarregar a aba B usa o par gravado por ela mesma: t3 é mantido e aparece na tela.
    tabB.engine.dispose();
    const reloaded = harness(db, storage, A, session);
    expect(reloaded.engine.restoreCache()).toBe(true);
    await reloaded.engine.connect();
    await reloaded.engine.sync();
    expect(leadIds(db)).toEqual(["t1", "t2", "t3"]);
    expect(reloaded.state.data.leads.map((l) => l.id).sort()).toEqual(["t1", "t2", "t3"]);
    expect(reloaded.state.data.leads.find((l) => l.id === "t1")?.notes).toBe("Editado na aba B");
  });

  it("gravação de outra aba marca a base como velha e a próxima sincronização atualiza a tela", async () => {
    const { db, session } = await seededDb();
    const storage = memoryStorage();
    const tabA = harness(db, storage, A, session);
    const tabB = harness(db, storage, A, session);
    await tabA.engine.connect();
    await tabB.engine.connect();
    tabA.edit((d) => d.leads.unshift(lead("t3", "Corte Fino", "Rua Pará, 12")));
    await tabA.engine.sync();
    tabB.engine.onStorage(localStateKey(A), storage.getItem(localStateKey(A)));
    expect(tabB.pendingTimers()).toBe(1);
    await tabB.flush();
    expect(tabB.state.data.leads.map((l) => l.id).sort()).toEqual(["t1", "t2", "t3"]);
  });

  it("par inconsistente ou do formato antigo nunca vira base de exclusões", async () => {
    const { db, session } = await seededDb();
    const full = sample();
    full.leads.push(lead("t3", "Corte Fino", "Rua Pará, 12"));
    await applyPlan(db.client, A, planSync(A, sample(), full));
    // Formato antigo: base com 3 leads e cache (gravado por outra aba) com 1 lead.
    const storage = memoryStorage({
      [legacySnapshotKey(A)]: JSON.stringify(full),
      [`prospector:v1:user:${A}:cloud`]: JSON.stringify({ leads: [full.leads[0]], selection: [] }),
      // Par de outra conta não serve para esta.
      [localStateKey(A)]: JSON.stringify({
        v: 2,
        userId: B,
        rev: "x",
        savedAt: 0,
        base: full,
        current: emptyCloudData(),
      }),
    });
    const tab = harness(db, storage, A, session);
    expect(tab.engine.restoreCache()).toBe(false);
    expect(storage.getItem(legacySnapshotKey(A))).toBeNull();
    const before = db.log.length;
    await tab.engine.connect();
    await tab.engine.sync();
    expect(writesSince(db, before)).toEqual([]);
    expect(leadIds(db)).toEqual(["t1", "t2", "t3"]);
    expect(readLocalState(storage, A)?.userId).toBe(A);
  });
});

describe("H2 — sessão encerrada ou trocada", () => {
  it("logout durante a sincronização não afeta a conta seguinte", async () => {
    let release = () => {};
    let reached = false;
    let hold = false;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { db, session } = await seededDb({
      before: async (_table, op) => {
        if (hold && op === "upsert") {
          reached = true;
          await gate;
        }
      },
    });
    const storage = memoryStorage();
    const tabA = harness(db, storage, A, session);
    await tabA.engine.connect();
    tabA.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Pendente da conta A";
    });
    hold = true;
    const pending = tabA.engine.sync();
    while (!reached) await tick();

    // Sai da conta A e entra a conta B enquanto o envio de A está em voo.
    const writesA = tabA.state.writes;
    const pairA = storage.getItem(localStateKey(A));
    tabA.engine.dispose();
    session.user = B;
    const logAtSwitch = db.log.length;
    release();
    expect(await pending).toBe(false);

    expect(tabA.state.writes).toBe(writesA);
    expect(storage.getItem(localStateKey(A))).toBe(pairA);
    // Só a requisição que já estava em voo chegou ao banco; nenhuma outra foi enviada.
    expect(db.log.length - logAtSwitch).toBe(1);

    const tabB = harness(db, storage, B, session);
    expect(tabB.engine.restoreCache()).toBe(false);
    expect(await tabB.engine.connect()).toBe("cloud");
    expect(tabB.state.data.leads).toEqual([]);
    expect(leadIds(db, B)).toEqual([]);
    // A alteração de A continua guardada no par de A para quando A voltar.
    expect(readLocalState(storage, A)?.current.leads.find((l) => l.id === "t1")?.notes).toBe(
      "Pendente da conta A",
    );
  });

  it("tela fechada durante o envio (mesma sessão): nenhuma etapa seguinte é enviada", async () => {
    let release = () => {};
    let reached = false;
    let hold = false;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { db, session } = await seededDb({
      before: async (table, op) => {
        if (hold && op === "upsert" && table === "prospector_leads") {
          reached = true;
          await gate;
        }
      },
    });
    const tab = harness(db, memoryStorage(), A, session);
    await tab.engine.connect();
    tab.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Em voo";
      d.followUps.push({
        id: "f2",
        leadId: "t1",
        date: "2026-12-12",
        time: "10:00",
        label: "Retornar",
        done: false,
      });
    });
    hold = true;
    const pending = tab.engine.sync();
    while (!reached) await tick();
    const writes = tab.state.writes;
    tab.engine.dispose();
    const logAtDispose = db.log.length;
    release();
    expect(await pending).toBe(false);
    expect(db.log.length - logAtDispose).toBe(1);
    expect(db.tables.get("prospector_follow_ups")!.some((r) => r["id"] === "f2")).toBe(false);
    expect(tab.state.writes).toBe(writes);
  });

  it("retentativa antiga não grava nada depois da troca de usuário", async () => {
    let offline = false;
    const { db, session } = await seededDb({ offline: () => offline });
    const storage = memoryStorage();
    const tabA = harness(db, storage, A, session);
    await tabA.engine.connect();
    offline = true;
    tabA.edit((d) => d.leads.unshift(lead("t3", "Corte Fino", "Rua Pará, 12")));
    expect(await tabA.engine.sync()).toBe(false);
    expect(tabA.lastStatus()?.[0]).toBe("offline");
    expect(tabA.pendingTimers()).toBe(1);

    tabA.engine.dispose();
    expect(tabA.pendingTimers()).toBe(0);
    offline = false;
    session.user = B;
    const before = db.log.length;
    await tabA.flush();
    expect(db.log.length).toBe(before);
    expect(leadIds(db)).toEqual(["t1", "t2"]);
  });

  it("sessão de outra conta sem desmontar a tela: nada é enviado e a alteração fica pendente", async () => {
    const { db, session } = await seededDb();
    const tabA = harness(db, memoryStorage(), A, session);
    await tabA.engine.connect();
    tabA.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Pendente";
    });
    session.user = B;
    const before = db.log.length;
    expect(await tabA.engine.sync()).toBe(false);
    expect(db.log.length).toBe(before);
    expect(tabA.state.data.leads.find((l) => l.id === "t1")?.notes).toBe("Pendente");
    session.user = A;
    expect(await tabA.engine.sync()).toBe(true);
    expect(db.tables.get("prospector_leads")!.find((r) => r["id"] === "t1")?.["notes"]).toBe(
      "Pendente",
    );
  });
});

describe("H3 — linha recusada ou em conflito", () => {
  it("um registro recusado não elimina as outras alterações pendentes", async () => {
    const { db, session } = await seededDb({
      reject: (table, row) =>
        table === "prospector_leads" && row["notes"] === "INVÁLIDO"
          ? { code: "23514", message: "check constraint" }
          : null,
    });
    const storage = memoryStorage();
    const tab = harness(db, storage, A, session);
    await tab.engine.connect();
    tab.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "INVÁLIDO";
      d.leads.find((l) => l.id === "t2")!.notes = "Proposta enviada";
      d.followUps.push({
        id: "f2",
        leadId: "t2",
        date: "2026-12-12",
        time: "10:00",
        label: "Retornar",
        done: false,
      });
      d.leads.unshift(lead("t5", "Navalha de Ouro", "Av. Brasil, 5"));
    });
    expect(await tab.engine.sync()).toBe(true);

    const rows = db.tables.get("prospector_leads")!;
    expect(rows.find((r) => r["id"] === "t2")?.["notes"]).toBe("Proposta enviada");
    expect(rows.find((r) => r["id"] === "t1")?.["notes"]).toBe("");
    expect(leadIds(db)).toEqual(["t1", "t2", "t5"]);
    expect(db.tables.get("prospector_follow_ups")!.some((r) => r["id"] === "f2")).toBe(true);
    // O item recusado continua na tela, isolado, e a pessoa é avisada.
    expect(tab.state.data.leads.find((l) => l.id === "t1")?.notes).toBe("INVÁLIDO");
    expect([...tab.engine.held.keys()]).toEqual(["leads:t1"]);
    expect(tab.lastStatus()).toEqual(["attention", 1]);
    expect(tab.state.notes).toHaveLength(1);

    // Novas alterações continuam sendo salvas normalmente.
    tab.edit((d) => {
      d.leads.find((l) => l.id === "t2")!.status = "negociacao";
    });
    await tab.engine.sync();
    expect(rows.find((r) => r["id"] === "t2")?.["status"]).toBe("negociacao");

    // Ao abrir de novo, o item retido continua lá e é reenviado.
    tab.engine.dispose();
    const reopened = harness(db, storage, A, session);
    reopened.engine.restoreCache();
    await reopened.engine.connect();
    expect(reopened.state.data.leads.find((l) => l.id === "t1")?.notes).toBe("INVÁLIDO");
    await reopened.engine.sync();
    expect([...reopened.engine.held.keys()]).toEqual(["leads:t1"]);
  });

  it("empresa já salva em outro dispositivo é mesclada, sem perder anotação nem follow-up", async () => {
    const { db, session } = await seededDb();
    const tab = harness(db, memoryStorage(), A, session);
    await tab.engine.connect();
    // Outro dispositivo salva "Corte Fino" com ID t9.
    const other = sample();
    other.leads.unshift(lead("t9", "Corte Fino", "Rua Pará, 12", { notes: "Visto no Instagram" }));
    await applyPlan(db.client, A, planSync(A, sample(), other));

    tab.edit((d) => {
      d.leads.unshift(
        lead("t9-local", "Corte Fino", "Rua Pará, 12", {
          notes: "Dono: João",
          status: "contatado",
        }),
      );
      d.followUps.push({
        id: "f9",
        leadId: "t9-local",
        date: "2026-12-15",
        time: "09:00",
        label: "Ligar",
        done: false,
      });
      d.leads.unshift(lead("t5", "Navalha de Ouro", "Av. Brasil, 5"));
    });
    expect(await tab.engine.sync()).toBe(true);
    expect(tab.state.notes[0]).toMatch(/mesclados/);
    await tab.flush();

    expect(leadIds(db)).toEqual(["t1", "t2", "t5", "t9"]);
    const merged = db.tables.get("prospector_leads")!.find((r) => r["id"] === "t9")!;
    expect(merged["notes"]).toContain("Visto no Instagram");
    expect(merged["notes"]).toContain("Dono: João");
    expect(merged["status"]).toBe("contatado");
    expect(db.tables.get("prospector_follow_ups")!.find((r) => r["id"] === "f9")?.["lead_id"]).toBe(
      "t9",
    );
    expect(tab.state.data.leads.some((l) => l.id === "t9-local")).toBe(false);
    expect(tab.engine.held.size).toBe(0);
    expect(tab.lastStatus()?.[0]).toBe("saved");
  });

  it("sessão expirada não é tratada como dado recusado: nada é retido nem descartado", async () => {
    const { db, session } = await seededDb();
    // O navegador ainda acha que a sessão é de A, mas o banco recebe a requisição como anônima.
    const clientSession = { user: A as string | null };
    const tab = harness(db, memoryStorage(), A, clientSession);
    await tab.engine.connect();
    tab.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Pendente";
    });
    session.user = null;
    expect(await tab.engine.sync()).toBe(false);
    expect(tab.lastStatus()?.[0]).toBe("offline");
    expect(tab.engine.held.size).toBe(0);
    expect(tab.state.notes).toEqual([]);
    expect(tab.state.data.leads.find((l) => l.id === "t1")?.notes).toBe("Pendente");

    session.user = A; // sessão renovada
    await tab.flush();
    expect(db.tables.get("prospector_leads")!.find((r) => r["id"] === "t1")?.["notes"]).toBe(
      "Pendente",
    );
    expect(tab.lastStatus()?.[0]).toBe("saved");
  });

  it("classifica sessão, conflito e recusa de forma distinta", () => {
    expect(
      classifyCloudError({ code: "42501", message: "permission denied for table prospector_leads" })
        .kind,
    ).toBe("auth");
    expect(classifyCloudError({ code: "PGRST301", message: "JWT expired", status: 401 }).kind).toBe(
      "auth",
    );
    expect(
      classifyCloudError({ code: "42501", message: "new row violates row-level security policy" })
        .kind,
    ).toBe("rejected");
    expect(classifyCloudError({ code: "23505", message: "duplicate key" }).kind).toBe("conflict");
  });
});

describe("rebase", () => {
  it("preserva alterações remotas e locais que não entram em conflito", async () => {
    const { db, session } = await seededDb();
    const storage = memoryStorage();
    const tab = harness(db, storage, A, session);
    await tab.engine.connect();
    tab.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Local";
      d.followUps = [];
    });
    tab.engine.dispose(); // fechou a aba antes de enviar

    const remote = sample();
    remote.leads.find((l) => l.id === "t2")!.notes = "Remoto";
    remote.leads.unshift(lead("t9", "Corte Fino", "Rua Pará, 12"));
    await applyPlan(db.client, A, planSync(A, sample(), remote));

    const reopened = harness(db, storage, A, session);
    reopened.engine.restoreCache();
    await reopened.engine.connect();
    await reopened.engine.sync();
    const rows = db.tables.get("prospector_leads")!;
    expect(rows.find((r) => r["id"] === "t1")?.["notes"]).toBe("Local");
    expect(rows.find((r) => r["id"] === "t2")?.["notes"]).toBe("Remoto");
    expect(leadIds(db)).toEqual(["t1", "t2", "t9"]);
    expect(db.tables.get("prospector_follow_ups")).toEqual([]);
  });
});

/**
 * Abas reais: cada gravação no localStorage compartilhado dispara `storage` nas OUTRAS abas
 * (assíncrono, como no navegador) e cada aplicação de dados na tela dispara noteLocalChange,
 * como o efeito do React faz. Temporizadores reais e curtos.
 */
function linkedStorage() {
  const entries: Record<string, string> = {};
  const tabs = new Set<{ onStorage: (key: string, value: string | null) => void }>();
  return {
    entries,
    view(owner: { onStorage: (key: string, value: string | null) => void }) {
      tabs.add(owner);
      return {
        getItem: (key: string) => (key in entries ? entries[key]! : null),
        setItem: (key: string, value: string) => {
          entries[key] = value;
          for (const tab of tabs) if (tab !== owner) setTimeout(() => tab.onStorage(key, value), 0);
        },
        removeItem: (key: string) => {
          delete entries[key];
        },
      };
    },
  };
}

function liveTab(
  db: Db,
  shared: ReturnType<typeof linkedStorage>,
  session: { user: string | null },
) {
  const owner = { onStorage: (_key: string, _value: string | null) => {} };
  const state = { data: emptyCloudData() as CloudData };
  const engine: CloudSyncEngine = new CloudSyncEngine({
    userId: A,
    client: db.client,
    storage: shared.view(owner),
    sessionUserId: async () => session.user,
    read: () => state.data,
    write: (data) => {
      state.data = structuredClone(data);
      // Efeito do React: toda mudança de estado grava o par e agenda o envio.
      queueMicrotask(() => engine.noteLocalChange());
    },
    onStatus: () => {},
    onRemoteLoaded: () => {},
    notify: () => {},
    debounceMs: 5,
    retryDelays: [5],
  });
  owner.onStorage = (key, value) => engine.onStorage(key, value);
  return {
    engine,
    state,
    async open() {
      await engine.connect();
      engine.schedule(0);
    },
    edit(change: (data: CloudData) => void) {
      const next = structuredClone(state.data);
      change(next);
      state.data = next;
      engine.noteLocalChange();
    },
    ids: () => state.data.leads.map((l) => l.id).sort(),
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const selectsSince = (db: Db, from: number) =>
  db.log.slice(from).filter((e) => e.op === "select").length;

describe("A1 — abas abertas ao mesmo tempo não entram em ciclo", () => {
  async function twoTabs() {
    const { db, session } = await seededDb();
    const shared = linkedStorage();
    const tabA = liveTab(db, shared, session);
    const tabB = liveTab(db, shared, session);
    await tabA.open();
    await tabB.open();
    await wait(150);
    return { db, shared, tabA, tabB };
  }

  it("abrir duas abas estabiliza: nenhuma consulta depois que ambas carregaram", async () => {
    const { db } = await twoTabs();
    const mark = db.log.length;
    await wait(250);
    expect(db.log.length - mark).toBe(0);
  });

  it("a aba B recebe a alteração da aba A uma vez, sem gerar novo ciclo de gravações", async () => {
    const { db, tabA, tabB } = await twoTabs();
    const mark = db.log.length;
    tabA.edit((d) => d.leads.unshift(lead("t3", "Corte Fino", "Rua Pará, 12")));
    await wait(250);
    expect(leadIds(db)).toEqual(["t1", "t2", "t3"]);
    expect(tabB.ids()).toEqual(["t1", "t2", "t3"]);
    // Uma recarga por aba no máximo (8 tabelas por recarga), nada além disso.
    expect(selectsSince(db, mark)).toBeLessThanOrEqual(16);
    const quiet = db.log.length;
    await wait(250);
    expect(db.log.length - quiet).toBe(0);
  });

  it("atualizações legítimas posteriores continuam chegando nas duas direções", async () => {
    const { db, tabA, tabB } = await twoTabs();
    tabA.edit((d) => d.leads.unshift(lead("t3", "Corte Fino", "Rua Pará, 12")));
    await wait(200);
    tabB.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Editado na aba B";
    });
    await wait(200);
    expect(tabA.state.data.leads.find((l) => l.id === "t1")?.notes).toBe("Editado na aba B");
    tabA.edit((d) => {
      d.leads = d.leads.filter((l) => l.id !== "t3");
    });
    await wait(200);
    expect(leadIds(db)).toEqual(["t1", "t2"]);
    expect(tabB.ids()).toEqual(["t1", "t2"]);
    const quiet = db.log.length;
    await wait(250);
    expect(db.log.length - quiet).toBe(0);
  });

  it("alterações simultâneas em abas diferentes não se perdem", async () => {
    const { db, tabA, tabB } = await twoTabs();
    tabA.edit((d) => d.leads.unshift(lead("t3", "Corte Fino", "Rua Pará, 12")));
    tabB.edit((d) => d.leads.unshift(lead("t4", "Barba Nobre", "Rua Acre, 7")));
    await wait(300);
    expect(leadIds(db)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(tabA.ids()).toEqual(["t1", "t2", "t3", "t4"]);
    expect(tabB.ids()).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("eventos repetidos ou antigos não provocam novas consultas", async () => {
    const { db, shared, tabA, tabB } = await twoTabs();
    const old = shared.entries[localStateKey(A)]!;
    tabA.edit((d) => d.leads.unshift(lead("t3", "Corte Fino", "Rua Pará, 12")));
    await wait(200);
    const latest = shared.entries[localStateKey(A)]!;
    const mark = db.log.length;
    for (let i = 0; i < 3; i++) {
      tabB.engine.onStorage(localStateKey(A), old);
      tabB.engine.onStorage(localStateKey(A), latest);
      tabA.engine.onStorage(localStateKey(A), old);
    }
    await wait(200);
    expect(db.log.length - mark).toBe(0);
    expect(tabB.ids()).toEqual(["t1", "t2", "t3"]);
  });
});

describe("M1 — alterações sem conexão em abas diferentes não se perdem", () => {
  async function offlineTabs() {
    let offline = false;
    const { db, session } = await seededDb({ offline: () => offline });
    const shared = linkedStorage();
    const tabA = liveTab(db, shared, session);
    const tabB = liveTab(db, shared, session);
    await tabA.open();
    await tabB.open();
    await wait(100);
    return { db, shared, session, tabA, tabB, setOffline: (v: boolean) => (offline = v) };
  }
  const notes = (data: CloudData, id: string) => data.leads.find((l) => l.id === id)?.notes;

  it("aba fechada sem conexão: a edição dela sobrevive no par e chega ao banco pela outra aba", async () => {
    const { db, shared, session, tabA, tabB, setOffline } = await offlineTabs();
    setOffline(true);
    tabA.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Editado offline na aba A";
    });
    await wait(60);
    // A aba B grava depois (só seleção/qualquer mudança): antes isso apagava a edição da A.
    tabB.edit((d) => d.leads.unshift(lead("t4", "Barba Nobre", "Rua Acre, 7")));
    await wait(60);
    tabA.engine.dispose(); // aba A fechada ainda sem conexão
    expect(notes(tabB.state.data, "t1")).toBe("Editado offline na aba A");
    // Uma aba nova (recarga) ainda encontra as duas alterações no navegador.
    const reopened = readLocalState(
      { getItem: (k) => shared.entries[k] ?? null, setItem: () => {}, removeItem: () => {} },
      A,
    );
    expect(reopened?.current.leads.find((l) => l.id === "t1")?.notes).toBe(
      "Editado offline na aba A",
    );
    expect(reopened?.current.leads.some((l) => l.id === "t4")).toBe(true);
    setOffline(false);
    tabB.engine.retryNow();
    await wait(150);
    expect(leadIds(db)).toEqual(["t1", "t2", "t4"]);
    const saved = db.tables.get("prospector_leads")!.find((r) => r["id"] === "t1")!;
    expect(JSON.stringify(saved)).toContain("Editado offline na aba A");
    expect(session.user).toBe(A);
  });

  it("alterações simultâneas sem conexão nas duas abas: reconexão envia tudo e ambas convergem", async () => {
    const { db, tabA, tabB, setOffline } = await offlineTabs();
    setOffline(true);
    tabA.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "Nota da A";
    });
    tabB.edit((d) => {
      d.leads = d.leads.filter((l) => l.id !== "t2");
      d.followUps = d.followUps.filter((f) => f.leadId !== "t2");
      d.sales = d.sales.map((s) => (s.leadId === "t2" ? { ...s, leadId: null } : s));
    });
    tabB.edit((d) => d.leads.unshift(lead("t4", "Barba Nobre", "Rua Acre, 7")));
    await wait(80);
    setOffline(false);
    tabA.engine.retryNow();
    tabB.engine.retryNow();
    await wait(250);
    expect(leadIds(db)).toEqual(["t1", "t4"]);
    for (const tab of [tabA, tabB]) {
      expect(tab.ids()).toEqual(["t1", "t4"]);
      expect(notes(tab.state.data, "t1")).toBe("Nota da A");
    }
    const quiet = db.log.length;
    await wait(200);
    expect(db.log.length - quiet).toBe(0);
  });

  it("gravação atrasada de uma aba não desfaz edição mais nova feita na outra", async () => {
    const { db, tabA, tabB, setOffline } = await offlineTabs();
    tabA.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "x";
    });
    await wait(120);
    tabB.edit((d) => {
      d.leads.find((l) => l.id === "t1")!.notes = "y";
    });
    await wait(120);
    // A aba A fica sem conexão e muda outro lead: o par dela não pode trazer "x" de volta.
    setOffline(true);
    tabA.edit((d) => {
      d.leads.find((l) => l.id === "t2")!.notes = "Outra nota";
    });
    await wait(80);
    expect(notes(tabB.state.data, "t1")).toBe("y");
    expect(notes(tabB.state.data, "t2")).toBe("Outra nota");
    setOffline(false);
    tabA.engine.retryNow();
    tabB.engine.retryNow();
    await wait(200);
    const t1 = db.tables.get("prospector_leads")!.find((r) => r["id"] === "t1")!;
    expect(JSON.stringify(t1)).toContain('"y"');
    expect(notes(tabA.state.data, "t1")).toBe("y");
  });
});

describe("marcas de empresa abordada — exclusão não ressuscita", () => {
  const MARK = "id:sintetico-qa-marca-1";
  const KEEP = "id:sintetico-qa-marca-2";
  const marks = (db: Db, userId = A) =>
    db.tables
      .get("prospector_contacted_marks")!
      .filter((r) => r["user_id"] === userId)
      .map((r) => String(r["fingerprint"]))
      .sort();
  async function withMarks() {
    const { db, session } = await seededDb();
    await applyPlan(db.client, A, planSync(A, sample(), { ...sample(), contacted: [MARK, KEEP] }));
    // Outra conta com a mesma marca: nunca pode ser afetada.
    session.user = B;
    await applyPlan(db.client, B, planSync(B, null, { ...emptyCloudData(), contacted: [MARK] }));
    session.user = A;
    return { db, session };
  }

  it("excluir, sincronizar e recarregar: a marca não volta (e a da outra conta fica)", async () => {
    const { db, session } = await withMarks();
    const storage = memoryStorage();
    const tab = harness(db, storage, A, session);
    await tab.engine.connect();
    expect(tab.state.data.contacted.sort()).toEqual([MARK, KEEP]);
    tab.edit((d) => { d.contacted = d.contacted.filter((f) => f !== MARK); });
    await tab.engine.sync();
    expect(marks(db)).toEqual([KEEP]);
    tab.engine.dispose();
    const reloaded = harness(db, storage, A, session);
    reloaded.engine.restoreCache();
    await reloaded.engine.connect();
    await reloaded.engine.sync();
    expect(reloaded.state.data.contacted).toEqual([KEEP]);
    expect(marks(db)).toEqual([KEEP]);
    expect(marks(db, B)).toEqual([MARK]);
  });

  it("resposta atrasada do banco (ainda com a marca) não desfaz a exclusão local", async () => {
    const { db, session } = await withMarks();
    const tab = harness(db, memoryStorage(), A, session);
    await tab.engine.connect();
    tab.edit((d) => { d.contacted = d.contacted.filter((f) => f !== MARK); });
    // Recarrega do banco antes do envio: o banco ainda tem a marca.
    tab.engine.requestRefresh();
    await tab.flush();
    expect(tab.state.data.contacted).toEqual([KEEP]);
    expect(marks(db)).toEqual([KEEP]);
  });

  it("duas abas: a aba desatualizada não regrava a marca excluída pela outra", async () => {
    const { db, session } = await withMarks();
    const storage = memoryStorage();
    const tabA = harness(db, storage, A, session);
    const tabB = harness(db, storage, A, session);
    await tabA.engine.connect();
    await tabB.engine.connect();
    tabA.edit((d) => { d.contacted = d.contacted.filter((f) => f !== MARK); });
    await tabA.engine.sync();
    expect(marks(db)).toEqual([KEEP]);
    // A aba B recebe o evento de armazenamento da aba A e depois sincroniza (inclusive com outra edição).
    tabB.engine.onStorage(localStateKey(A), storage.getItem(localStateKey(A)));
    tabB.edit((d) => { d.monthlySalesGoal = 1234; });
    await tabB.flush();
    expect(tabB.state.data.contacted).toEqual([KEEP]);
    expect(marks(db)).toEqual([KEEP]);
    // Reconexão da aba B (nova carga completa) também não traz de volta.
    tabB.engine.retryNow();
    await tabB.flush();
    expect(marks(db)).toEqual([KEEP]);
    expect(marks(db, B)).toEqual([MARK]);
  });

  it("marca nova adicionada em outra aba continua sendo preservada (não perde abordagens)", async () => {
    const { db, session } = await withMarks();
    const storage = memoryStorage();
    const tabA = harness(db, storage, A, session);
    const tabB = harness(db, storage, A, session);
    await tabA.engine.connect();
    await tabB.engine.connect();
    tabA.edit((d) => { d.contacted = [...d.contacted, "id:sintetico-qa-marca-3"]; });
    await tabA.engine.sync();
    tabB.edit((d) => { d.monthlySalesGoal = 99; });
    await tabB.flush();
    expect(marks(db)).toEqual([MARK, KEEP, "id:sintetico-qa-marca-3"].sort());
  });
});
