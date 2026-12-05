/**
 * A2 — restauração de backup: modo navegador grava aqui; modo nuvem mescla na conta,
 * sem apagar nada e anunciando sucesso só ao concluir. Banco em memória, sem serviços externos.
 */
import { afterEach, describe, expect, it } from "vitest";
import { dataKey, setDataMode, setStorageUser } from "@/features/auth/user-storage";
import {
  createCompleteBackup,
  parseBackup,
  recoveryStorageKey,
  restoreCompleteBackup,
  type CompleteBackup,
} from "@/features/prospector/backup";
import { A, fakeDb, lead, sample } from "./__fixtures__/fake-db";
import { emptyCloudData, type CloudData } from "./model";
import { planSync } from "./plan";
import { applyPlan } from "./repository";
import { applyCloudRestore, restoreInBrowser, restoreInCloud } from "./restore-flow";
import { CloudSyncEngine } from "./sync-engine";

function storage(failWrites = () => false): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => {
      if (failWrites()) throw new DOMException("cota excedida", "QuotaExceededError");
      values.set(k, v);
    },
    removeItem: (k) => {
      values.delete(k);
    },
    clear: () => values.clear(),
  };
}

function ui() {
  const events: string[] = [];
  return {
    events,
    success: (m: string) => events.push(`ok:${m}`),
    failure: (m: string) => events.push(`erro:${m}`),
    reload: () => events.push("reload"),
  };
}

/** Backup no formato real: CRM em prospector:v1 + uma preferência deste navegador. */
function backupWith(leads: CloudData["leads"]): CompleteBackup {
  const crm = {
    ...emptyCloudData(),
    leads,
    followUps: [],
    activities: [],
    savedSearches: [],
    sales: [],
    selection: [],
  };
  return parseBackup(
    JSON.stringify({
      format: "prospector-backup-v2",
      createdAt: "2026-12-04T10:00:00.000Z",
      entries: { "prospector:v1": JSON.stringify(crm), "prospector:accent": "red" },
    }),
  );
}

async function cloudAccount(
  options: { offline?: () => boolean; before?: () => Promise<void> } = {},
) {
  const session = { user: A as string | null };
  const db = fakeDb({
    session,
    ...(options.offline ? { offline: options.offline } : {}),
    ...(options.before ? { before: options.before } : {}),
  });
  await applyPlan(db.client, A, planSync(A, null, sample()));
  const state = { data: emptyCloudData() as CloudData };
  const engine = new CloudSyncEngine({
    userId: A,
    client: db.client,
    storage: storage(),
    sessionUserId: async () => session.user,
    read: () => state.data,
    write: (data) => {
      state.data = structuredClone(data);
    },
    onStatus: () => {},
    onRemoteLoaded: () => {},
    notify: () => {},
    setTimer: () => null,
    clearTimer: () => {},
  });
  expect(await engine.connect()).toBe("cloud");
  const apply = (backup: CompleteBackup) => applyCloudRestore(engine, state.data, backup, A);
  const ids = () =>
    db.tables
      .get("prospector_leads")!
      .map((r) => String(r["id"]))
      .sort();
  return { db, engine, state, apply, ids };
}

afterEach(() => {
  setDataMode("local");
  setStorageUser(null);
});

describe("A2 — restauração de backup", () => {
  it("modo navegador: grava os dados neste navegador, avisa e recarrega", () => {
    setStorageUser(A);
    const s = storage();
    const view = ui();
    expect(
      restoreInBrowser(s, backupWith([lead("t9", "Navalha Nova", "Rua Bahia, 9")]), view),
    ).toBe(true);
    expect(JSON.parse(s.getItem(dataKey("prospector:v1"))!).leads[0].id).toBe("t9");
    expect(s.getItem("prospector:accent")).toBe("red");
    expect(s.getItem(recoveryStorageKey())).not.toBeNull();
    expect(view.events).toEqual(["ok:Backup restaurado. Recarregando o Prospector…", "reload"]);
  });

  it("modo navegador com falha: nada de sucesso nem recarga, dados anteriores mantidos", () => {
    setStorageUser(A);
    let fail = false;
    const s = storage(() => fail);
    s.setItem(dataKey("prospector:v1"), "anterior");
    fail = true;
    const view = ui();
    expect(restoreInBrowser(s, backupWith([]), view)).toBe(false);
    expect(s.getItem(dataKey("prospector:v1"))).toBe("anterior");
    expect(view.events).toHaveLength(1);
    expect(view.events[0]).toMatch(/^erro:/);
  });

  it("modo nuvem: gravar o backup no navegador é recusado (nunca 'sucesso' sem efeito)", () => {
    setStorageUser(A);
    setDataMode("cloud");
    const s = storage();
    expect(() => restoreCompleteBackup(s, backupWith([]))).toThrow(/conta/);
    expect(s.length).toBe(0);
    const view = ui();
    expect(restoreInBrowser(s, backupWith([]), view)).toBe(false);
    expect(view.events.some((e) => e.startsWith("ok:") || e === "reload")).toBe(false);
  });

  it("modo nuvem: o backup é mesclado na conta sem apagar nem substituir o que já existe", async () => {
    setStorageUser(A);
    setDataMode("cloud");
    const account = await cloudAccount();
    const t1 = lead("t1", "Barbearia Centro", "Rua Sergipe, 100", { notes: "Nota do backup" });
    const backup = backupWith([lead("t9", "Navalha Nova", "Rua Bahia, 9"), t1]);
    const device = storage();
    const view = ui();
    expect(await restoreInCloud(backup, { apply: account.apply, storage: device }, view)).toBe(
      true,
    );
    expect(account.ids()).toEqual(["t1", "t2", "t9"]);
    const saved = account.db.tables.get("prospector_leads")!.find((r) => r["id"] === "t1")!;
    expect(JSON.stringify(saved)).toContain("Nota do backup");
    expect(account.db.tables.get("prospector_follow_ups")!.map((r) => r["id"])).toEqual(["f1"]);
    expect(account.db.tables.get("prospector_sales")!.map((r) => r["id"])).toEqual(["s1"]);
    expect(device.getItem("prospector:accent")).toBe("red");
    expect(view.events).toEqual([
      "ok:Backup restaurado na sua conta. Os itens que já estavam nela foram mantidos.",
    ]);
  });

  it("modo nuvem: 'recuperar antes da restauração' também passa pela conta, sem apagar nada", async () => {
    setStorageUser(A);
    setDataMode("cloud");
    const account = await cloudAccount();
    // Ponto de recuperação gravado antes (inclui a cópia local dos dados da conta).
    const before = storage();
    before.setItem(
      dataKey("prospector:v1"),
      JSON.stringify({
        ...emptyCloudData(),
        leads: [lead("t7", "Corte Antigo", "Rua Pará, 7")],
        selection: [],
      }),
    );
    const recovery = createCompleteBackup(before);
    const device = storage();
    device.setItem(recoveryStorageKey(), JSON.stringify(recovery));
    const view = ui();
    const raw = device.getItem(recoveryStorageKey())!;
    expect(
      await restoreInCloud(parseBackup(raw), { apply: account.apply, storage: device }, view),
    ).toBe(true);
    expect(account.ids()).toEqual(["t1", "t2", "t7"]);
    expect(view.events[0]).toMatch(/^ok:/);
  });

  it("modo nuvem com falha de conexão: sem sucesso, nada da conta apagado e alteração pendente", async () => {
    setStorageUser(A);
    setDataMode("cloud");
    let offline = false;
    const account = await cloudAccount({ offline: () => offline });
    offline = true;
    const device = storage();
    const view = ui();
    const backup = backupWith([lead("t9", "Navalha Nova", "Rua Bahia, 9")]);
    expect(await restoreInCloud(backup, { apply: account.apply, storage: device }, view)).toBe(
      false,
    );
    expect(view.events).toHaveLength(1);
    expect(view.events[0]).toMatch(/^erro:/);
    expect(device.getItem("prospector:accent")).toBeNull();
    expect(account.ids()).toEqual(["t1", "t2"]);
    expect(account.engine.hasPending()).toBe(true);
    offline = false;
    expect(await account.engine.sync()).toBe(true);
    expect(account.ids()).toEqual(["t1", "t2", "t9"]);
  });

  it("sucesso só é anunciado quando a conta termina de gravar", async () => {
    setStorageUser(A);
    setDataMode("cloud");
    let release = () => {};
    let gate: Promise<void> | null = null;
    const account = await cloudAccount({ before: () => gate ?? Promise.resolve() });
    gate = new Promise((resolve) => (release = resolve));
    const view = ui();
    const running = restoreInCloud(
      backupWith([lead("t9", "Navalha Nova", "Rua Bahia, 9")]),
      { apply: account.apply, storage: storage() },
      view,
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(view.events).toEqual([]);
    gate = null;
    release();
    expect(await running).toBe(true);
    expect(view.events[0]).toMatch(/^ok:/);
    expect(account.ids()).toEqual(["t1", "t2", "t9"]);
  });
});
