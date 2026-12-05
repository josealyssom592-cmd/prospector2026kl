/**
 * M3 — edição feita enquanto uma recarga está em andamento não é sobrescrita pela resposta.
 * Simula o React: `read` devolve o último estado RENDERIZADO; edições e gravações do motor
 * entram numa fila de atualizações aplicada só no próximo render.
 */
import { describe, expect, it } from "vitest";
import { A, fakeDb, lead, memoryStorage, sample } from "./__fixtures__/fake-db";
import { emptyCloudData, type CloudData } from "./model";
import { planSync } from "./plan";
import { reconcileSlices, slicesOf, type CloudSlices } from "./reconcile";
import { applyPlan } from "./repository";
import { CloudSyncEngine } from "./sync-engine";

type Updater = (prev: CloudData) => CloudData;

function reactLike(reconcile: boolean) {
  let rendered = emptyCloudData() as CloudData;
  let ref = rendered; // stateRef: atualizado no render e, de imediato, pela gravação do motor
  const queue: Updater[] = [];
  return {
    read: () => ref,
    write(data: CloudData, basis: CloudData | null) {
      ref = { ...ref, ...slicesOf(data) };
      queue.push((prev) => ({
        ...prev,
        ...(reconcile ? reconcileSlices(prev, data, basis) : (slicesOf(data) as CloudSlices)),
      }));
    },
    /** Edição da pessoa: setState(prev => ...) ainda não renderizado. */
    edit(change: (data: CloudData) => CloudData) {
      queue.push(change);
    },
    render() {
      for (const update of queue.splice(0)) rendered = update(rendered);
      ref = rendered;
    },
    state: () => rendered,
  };
}

async function scenario(reconcile: boolean) {
  const session = { user: A as string | null };
  let gate: Promise<void> | null = null;
  const db = fakeDb({ session, before: () => gate ?? Promise.resolve() });
  await applyPlan(db.client, A, planSync(A, null, sample()));
  const ui = reactLike(reconcile);
  const engine = new CloudSyncEngine({
    userId: A,
    client: db.client,
    storage: memoryStorage(),
    sessionUserId: async () => session.user,
    read: ui.read,
    write: (data, basis) => ui.write(data, basis),
    onStatus: () => {},
    onRemoteLoaded: () => {},
    notify: () => {},
    setTimer: () => null,
    clearTimer: () => {},
  });
  await engine.connect();
  ui.render();

  // Outro dispositivo muda a conta enquanto esta tela está aberta.
  const other = structuredClone(ui.state());
  other.leads.find((l) => l.id === "t2")!.notes = "Mudança remota";
  await applyPlan(db.client, A, planSync(A, ui.state(), other));

  // 1) Começa a recarga (respostas seguradas).
  let release = () => {};
  gate = new Promise((resolve) => (release = resolve));
  engine.requestRefresh();
  const reload = engine.sync();
  await new Promise((resolve) => setTimeout(resolve, 5));
  // 2) A pessoa edita enquanto a recarga está em andamento: atualização na fila do React.
  ui.edit((prev) => ({
    ...prev,
    leads: [lead("t5", "Navalha de Ouro", "Rua Ceará, 5"), ...prev.leads],
  }));
  // 3) Chega a resposta remota: o motor grava na tela calculando a partir da leitura antiga.
  gate = null;
  release();
  await reload;
  ui.render();
  return { db, engine, ui };
}

describe("M3 — edição durante a recarga", () => {
  it("reproduz a perda sem reconciliação (controle do teste)", async () => {
    const { ui } = await scenario(false);
    expect(ui.state().leads.some((l) => l.id === "t5")).toBe(false);
  });

  it("aplica a resposta sobre o estado mais recente: edição local e mudança remota preservadas", async () => {
    const { db, engine, ui } = await scenario(true);
    const leads = ui.state().leads;
    expect(leads.some((l) => l.id === "t5")).toBe(true);
    expect(leads.find((l) => l.id === "t2")?.notes).toBe("Mudança remota");
    // A edição segue para o banco no envio seguinte, sem apagar nada.
    expect(await engine.sync()).toBe(true);
    const ids = db.tables
      .get("prospector_leads")!
      .map((r) => String(r["id"]))
      .sort();
    expect(ids).toEqual(["t1", "t2", "t5"]);
  });

  it("sem edição concorrente, os dados do motor são aplicados exatamente como vieram", () => {
    const data = sample();
    const basis = emptyCloudData();
    const latest = slicesOf(basis);
    expect(reconcileSlices(latest, data, basis).leads).toBe(data.leads);
  });
});
