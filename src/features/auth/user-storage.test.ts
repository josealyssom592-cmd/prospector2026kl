import { afterEach, describe, expect, it } from "vitest";
import {
  claimLegacyData,
  logicalKey,
  PRIVATE_STORAGE_KEYS,
  scopedKey,
  setStorageUser,
} from "./user-storage";
import {
  createCompleteBackup,
  parseBackup,
  recoveryStorageKey,
  restoreCompleteBackup,
} from "@/features/prospector/backup";

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => {
      values.set(k, v);
    },
    removeItem: (k) => {
      values.delete(k);
    },
    clear: () => values.clear(),
  };
}
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const crm = (name: string) =>
  JSON.stringify({
    leads: [],
    followUps: [],
    activities: [],
    savedSearches: [],
    sales: [],
    monthlySalesGoal: 0,
    selection: [],
    profile: { personalName: name, companyName: "" },
    emails: {},
  });

afterEach(() => setStorageUser(null));

describe("chaves por conta", () => {
  it("chaves privadas ganham o escopo da conta; as demais não", () => {
    expect(scopedKey("prospector:v1", A)).toBe(`prospector:v1:user:${A}`);
    expect(scopedKey("prospector:accent", A)).toBe("prospector:accent");
    expect(scopedKey("prospector:v1", null)).toBe("prospector:v1");
  });
  it("a chave lógica ignora dados de outra conta", () => {
    expect(logicalKey(`prospector:v1:user:${A}`, A)).toBe("prospector:v1");
    expect(logicalKey(`prospector:v1:user:${B}`, A)).toBeNull();
    expect(logicalKey("prospector:v1", A)).toBeNull();
    expect(logicalKey("prospector:accent", A)).toBe("prospector:accent");
  });
});

describe("importação local única dos dados anteriores ao login", () => {
  it("a primeira conta recebe os dados e a chave compartilhada é esvaziada", () => {
    const s = storage();
    s.setItem("prospector:v1", crm("Dono"));
    s.setItem("prospector:contacted:v1", '["id:1"]');
    expect(claimLegacyData(s, A).sort()).toEqual(["prospector:contacted:v1", "prospector:v1"]);
    expect(s.getItem(`prospector:v1:user:${A}`)).toBe(crm("Dono"));
    for (const key of PRIVATE_STORAGE_KEYS) expect(s.getItem(key)).toBeNull();
    // Uma segunda conta no mesmo navegador começa vazia.
    expect(claimLegacyData(s, B)).toEqual([]);
    expect(s.getItem(`prospector:v1:user:${B}`)).toBeNull();
  });
  it("nunca sobrescreve dados já existentes da conta", () => {
    const s = storage();
    s.setItem(`prospector:v1:user:${A}`, crm("Atual"));
    s.setItem("prospector:v1", crm("Antigo"));
    expect(claimLegacyData(s, A)).toEqual([]);
    expect(s.getItem(`prospector:v1:user:${A}`)).toBe(crm("Atual"));
    expect(s.getItem(`prospector:v1:user:${A}:legacy`)).toBe(crm("Antigo"));
    expect(s.getItem("prospector:v1")).toBeNull();
  });
});

describe("backup respeita a conta ativa", () => {
  it("exporta só a carteira da conta ativa, com chaves lógicas", () => {
    const s = storage();
    s.setItem(`prospector:v1:user:${A}`, crm("Ana"));
    s.setItem(`prospector:v1:user:${B}`, crm("Bruno"));
    s.setItem("prospector:accent", "red");
    setStorageUser(A);
    const backup = createCompleteBackup(s);
    expect(Object.keys(backup.entries).sort()).toEqual(["prospector:accent", "prospector:v1"]);
    expect(backup.entries["prospector:v1"]).toBe(crm("Ana"));
    expect(JSON.stringify(backup)).not.toContain("Bruno");
  });
  it("restaura na conta ativa sem tocar na outra", () => {
    const s = storage();
    s.setItem(`prospector:v1:user:${B}`, crm("Bruno"));
    setStorageUser(A);
    restoreCompleteBackup(
      s,
      parseBackup(
        JSON.stringify({
          format: "prospector-backup-v2",
          createdAt: "",
          entries: { "prospector:v1": crm("Ana") },
        }),
      ),
    );
    expect(s.getItem(`prospector:v1:user:${A}`)).toBe(crm("Ana"));
    expect(s.getItem(`prospector:v1:user:${B}`)).toBe(crm("Bruno"));
    expect(recoveryStorageKey()).toBe(`prospector:complete-recovery:v2:user:${A}`);
    expect(s.getItem(recoveryStorageKey())).not.toBeNull();
  });
});

import { clearAccountCaches as clearCaches } from "./user-storage";
describe("limpeza ao sair", () => {
  it("apaga o cache da nuvem só quando sincronizado e nunca os dados locais originais", () => {
    const data = new Map<string, string>([
      ["prospector:v1:user:u1:cloud", "x"],
      ["prospector:v1:user:u1", "local"],
      ["prospector:v1:user:u2:cloud", "outra"],
      ["prospector:translations:v1", "{}"],
    ]);
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    expect(clearCaches(storage, "u1", false)).toEqual(["prospector:translations:v1"]);
    expect(data.has("prospector:v1:user:u1:cloud")).toBe(true);
    expect(clearCaches(storage, "u1", true)).toEqual(["prospector:v1:user:u1:cloud"]);
    expect(data.has("prospector:v1:user:u1")).toBe(true);
    expect(data.has("prospector:v1:user:u2:cloud")).toBe(true);
  });
});
