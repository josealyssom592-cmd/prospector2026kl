/**
 * Persistência em nuvem com um banco em memória que imita o PostgREST
 * (chaves primárias, upsert, filtros por usuário e unicidade da carteira).
 * Dados SIMULADOS, somente neste teste; nenhum serviço externo é chamado.
 */
import { describe, expect, it } from "vitest";
import { A, B, fakeDb, lead, sample, type Row } from "./__fixtures__/fake-db";
import { hasImportableChanges, planImport, readLocalDataset } from "./local-import";
import { emptyCloudData, type CloudData } from "./model";
import { isEmptyPlan, planSync, rebase } from "./plan";
import { applyPlan, classifyCloudError, fetchCloudData } from "./repository";
import { historyRows, leadFromRow, leadRow } from "./rows";

describe("conversão para linhas do banco", () => {
  it("lead e histórico voltam iguais depois de gravados", () => {
    const original = sample().leads[0]!;
    const back = leadFromRow(leadRow(A, original) as unknown as Row, historyRows(A, original) as unknown as Row[]);
    expect(back).toEqual(original);
  });
  it("identidades da empresa alimentam a unicidade do banco", () => {
    const row = leadRow(A, sample().leads[1]!);
    expect(row.source_key).toBe("id:t1");
    expect(row.address_key).toBe("na:barbeariacentro|ruasergipe100");
  });
  it("textos acima do limite do banco são ajustados em vez de travar a sincronização", () => {
    const row = leadRow(A, lead("x", "X", "Rua Y, 1", { notes: "a".repeat(25_000) }));
    expect(row.notes).toHaveLength(20_000);
  });
});

describe("plano de sincronização", () => {
  it("conta vazia recebe tudo; sem mudanças não há envio", () => {
    const data = sample();
    const plan = planSync(A, null, data);
    expect(plan.upserts.leads).toHaveLength(2);
    expect(plan.upserts.history).toHaveLength(2);
    expect(plan.upserts.prefs).not.toBeNull();
    expect(isEmptyPlan(planSync(A, data, structuredClone(data)))).toBe(true);
  });
  it("editar uma anotação envia só aquele lead", () => {
    const base = sample();
    const next = structuredClone(base);
    next.leads[1]!.notes = "Ligar à tarde";
    const plan = planSync(A, base, next);
    expect(plan.upserts.leads.map((l) => l.id)).toEqual(["t1"]);
    expect(plan.upserts.history).toHaveLength(0);
  });
  it("novo registro de histórico não regrava os antigos", () => {
    const base = sample();
    const next = structuredClone(base);
    next.leads[0]!.history.unshift({ id: "novo", date: "04/12/2026, 08:00", label: "Contato registrado (whatsapp)" });
    const plan = planSync(A, base, next);
    expect(plan.upserts.history.map((h) => h.id)).toEqual(["novo"]);
  });
  it("excluir lead não manda exclusões de histórico e follow-ups (cascata no banco)", () => {
    const base = sample();
    const next = { ...structuredClone(base), leads: base.leads.filter((l) => l.id !== "t2"), followUps: [] };
    const plan = planSync(A, base, next);
    expect(plan.deletes.leads).toEqual(["t2"]);
    expect(plan.deletes.history).toEqual([]);
    expect(plan.deletes.followUps).toEqual([]);
  });
  it("follow-up sem lead não é enviado (respeita a chave estrangeira)", () => {
    const data = { ...sample(), followUps: [{ id: "orfao", leadId: "nao-existe", date: "2026-12-10", time: "09:00", label: "x", done: false }] };
    expect(planSync(A, null, data).upserts.followUps).toEqual([]);
  });
});

describe("persistência e recuperação (banco em memória)", () => {
  it("o que foi salvo volta igual ao abrir em outro dispositivo", async () => {
    const db = fakeDb();
    const data = sample();
    await applyPlan(db.client, A, planSync(A, null, data));
    const loaded = await fetchCloudData(db.client, A);
    expect(loaded.leads.map((l) => l.id)).toEqual(["t2", "t1"]);
    expect(loaded.leads[0]).toEqual(data.leads[0]);
    expect(loaded.followUps).toEqual(data.followUps);
    expect(loaded.savedSearches).toEqual(data.savedSearches);
    expect(loaded.activities).toEqual(data.activities);
    expect(loaded.sales[0]?.totalValue).toBe(1500);
    expect(loaded.profile).toEqual(data.profile);
    expect(loaded.monthlySalesGoal).toBe(5000);
    expect(loaded.emails).toEqual(data.emails);
    expect(loaded.templates).toEqual(data.templates);
    expect([...loaded.contacted].sort()).toEqual([...data.contacted].sort());
    // Recarregado, o estado não gera novo envio.
    expect(isEmptyPlan(planSync(A, loaded, loaded))).toBe(true);
  });
  it("cada conta só recebe os próprios dados", async () => {
    const db = fakeDb();
    await applyPlan(db.client, A, planSync(A, null, sample()));
    const other = await fetchCloudData(db.client, B);
    expect(other.leads).toEqual([]);
    expect(other.sales).toEqual([]);
    expect(other.profile).toEqual({ personalName: "", companyName: "" });
  });
  it("editar, excluir e repetir o envio após falha parcial é seguro", async () => {
    const db = fakeDb();
    const base = sample();
    await applyPlan(db.client, A, planSync(A, null, base));
    const next = structuredClone(base);
    next.leads = next.leads.filter((l) => l.id !== "t1");
    next.leads[0]!.status = "negociacao";
    const plan = planSync(A, base, next);
    await applyPlan(db.client, A, plan);
    await applyPlan(db.client, A, plan); // reenvio idempotente
    const loaded = await fetchCloudData(db.client, A);
    expect(loaded.leads.map((l) => [l.id, l.status])).toEqual([["t2", "negociacao"]]);
    expect(db.tables.get("prospector_lead_history")!.filter((h) => h["lead_id"] === "t1")).toEqual([]);
  });
  it("a mesma empresa com outro ID é recusada como duplicada, sem bloquear o resto", async () => {
    const db = fakeDb();
    const base = sample();
    await applyPlan(db.client, A, planSync(A, null, base));
    const next = structuredClone(base);
    next.leads.unshift(lead("outro-id", "Barbearia Centro", "Rua Sergipe, 100"));
    next.leads.find((l) => l.id === "t1")!.notes = "Alteração válida no mesmo envio";
    const { failed } = await applyPlan(db.client, A, planSync(A, base, next));
    // O lead duplicado e o histórico dele ficam de fora; o resto do envio é gravado.
    expect(failed.map((f) => [f.key.split("\u0001")[0], f.kind])).toEqual([
      ["leads:outro-id", "conflict"],
      ["history:outro-id", "rejected"],
    ]);
    expect((await fetchCloudData(db.client, A)).leads.find((l) => l.id === "t1")?.notes).toBe("Alteração válida no mesmo envio");
  });
  it("lê mais de 1000 registros em páginas", async () => {
    const db = fakeDb();
    const data = { ...emptyCloudData(), contacted: Array.from({ length: 2300 }, (_, i) => `id:x${i}`) };
    await applyPlan(db.client, A, planSync(A, null, data));
    expect((await fetchCloudData(db.client, A)).contacted).toHaveLength(2300);
  });
});

describe("alterações pendentes ao reconectar (rebase)", () => {
  it("mantém o que veio de outro dispositivo e reaplica as mudanças locais", () => {
    const base = sample();
    const remote = structuredClone(base);
    remote.leads.unshift(lead("t9", "Corte Fino", "Rua Pará, 12")); // salvo em outro dispositivo
    const current = structuredClone(base);
    current.leads[1]!.notes = "Editado offline";
    current.leads.unshift(lead("t5", "Navalha de Ouro", "Av. Brasil, 5"));
    current.followUps = [];
    const merged = rebase(remote, base, current);
    expect(merged.leads.map((l) => l.id).sort()).toEqual(["t1", "t2", "t5", "t9"]);
    expect(merged.leads.find((l) => l.id === "t1")?.notes).toBe("Editado offline");
    expect(merged.followUps).toEqual([]);
    // Só as mudanças locais são enviadas.
    const plan = planSync(A, remote, merged);
    expect(plan.upserts.leads.map((l) => l.id).sort()).toEqual(["t1", "t5"]);
    expect(plan.deletes.followUps).toEqual(["f1"]);
  });
  it("empresa salva offline que outro dispositivo já salvou não duplica", () => {
    const base = sample();
    const remote = structuredClone(base);
    remote.leads.unshift(lead("t9", "Corte Fino", "Rua Pará, 12"));
    const current = structuredClone(base);
    current.leads.unshift(lead("t9-outro-id", "Corte Fino", "Rua Pará, 12"));
    const merged = rebase(remote, base, current);
    expect(merged.leads.filter((l) => l.name === "Corte Fino").map((l) => l.id)).toEqual(["t9"]);
  });
});

describe("importação dos dados deste navegador", () => {
  const storage = (entries: Record<string, string>) => ({
    getItem: (k: string) => entries[k] ?? null,
    setItem: (k: string, v: string) => {
      entries[k] = v;
    },
  });

  it("lê só os dados locais da conta ativa", () => {
    const local = sample();
    const s = storage({
      [`prospector:v1:user:${A}`]: JSON.stringify({ leads: local.leads, followUps: local.followUps }),
      [`prospector:v1:user:${B}`]: JSON.stringify({ leads: [lead("b1", "Outra", "Rua B, 1")] }),
      [`prospector:v1:user:${A}:cloud`]: JSON.stringify({ leads: [lead("cache", "Cache", "Rua C, 1")] }),
    });
    const dataset = readLocalDataset(s, A);
    expect(dataset?.data.leads.map((l) => l.id)).toEqual(["t2", "t1"]);
    expect(readLocalDataset(s, "sem-dados")).toBeNull();
  });

  it("prévia conta o que entra, mescla repetidos e não altera os dados locais", () => {
    const cloud: CloudData = {
      ...emptyCloudData(),
      leads: [lead("nuvem-1", "Barbearia Centro", "Rua Sergipe, 100", { status: "contatado", notes: "Já liguei" })],
    };
    const local = sample();
    local.leads[1]!.notes = "Dono se chama João";
    local.leads[1]!.history.unshift({ id: "h-local", date: "02/12/2026", label: "Contato registrado (ligacao)" });
    local.followUps.push({ id: "f2", leadId: "t1", date: "2026-12-12", time: "10:00", label: "Retornar", done: false });
    local.followUps.push({ id: "f3", leadId: "removido", date: "2026-12-12", time: "10:00", label: "Órfão", done: false });
    const frozen = structuredClone(local);
    const { merged, preview } = planImport(cloud, local);

    expect(local).toEqual(frozen);
    expect(preview.newLeads).toBe(1);
    expect(preview.mergedLeads).toBe(1);
    expect(preview.followUps).toBe(2);
    expect(preview.skippedFollowUps).toBe(1);
    expect(preview.sales).toBe(1);
    expect(preview.savedSearches).toBe(1);
    expect(preview.templates && preview.profile && preview.goal).toBe(true);

    const barbearia = merged.leads.filter((l) => l.name === "Barbearia Centro");
    expect(barbearia).toHaveLength(1);
    expect(barbearia[0]?.id).toBe("nuvem-1");
    expect(barbearia[0]?.notes).toContain("Já liguei");
    expect(barbearia[0]?.notes).toContain("Dono se chama João");
    expect(barbearia[0]?.history.map((h) => h.id)).toContain("h-local");
    expect(barbearia[0]?.status).toBe("contatado");
    // Follow-up do lead repetido passa a apontar para o lead da conta.
    expect(merged.followUps.find((f) => f.id === "f2")?.leadId).toBe("nuvem-1");
    expect(merged.followUps.some((f) => f.id === "f3")).toBe(false);
    // Etapa comercial mais avançada do lead novo é preservada.
    expect(merged.leads.find((l) => l.id === "t2")?.status).toBe("interessado");
  });

  it("importar de novo não duplica nada", async () => {
    const db = fakeDb();
    const local = sample();
    const first = planImport(emptyCloudData(), local);
    await applyPlan(db.client, A, planSync(A, null, first.merged));
    const cloud = await fetchCloudData(db.client, A);
    const again = planImport(cloud, local);
    expect(hasImportableChanges(again.preview)).toBe(false);
    expect(isEmptyPlan(planSync(A, cloud, again.merged))).toBe(true);
  });
});

describe("classificação de falhas", () => {
  it("separa banco desatualizado, conflito, recusa e rede", () => {
    expect(classifyCloudError({ code: "PGRST205", message: "Could not find the table" }).kind).toBe("schema");
    expect(classifyCloudError({ code: "23505", message: "duplicate" }).kind).toBe("conflict");
    expect(classifyCloudError({ code: "42501", message: "new row violates row-level security" }).kind).toBe("rejected");
    expect(classifyCloudError({ code: "", message: "TypeError: Failed to fetch" }).kind).toBe("network");
    expect(classifyCloudError({ code: "PGRST301", message: "JWT expired" }).kind).toBe("auth");
  });
});
