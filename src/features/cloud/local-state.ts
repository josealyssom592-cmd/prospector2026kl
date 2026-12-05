/**
 * Cópia local da conta: base (último estado confirmado pelo banco) e atual
 * (o que a pessoa vê, com alterações ainda não enviadas), gravadas JUNTAS numa
 * única chave. Uma base de uma aba nunca é combinada com o estado de outra:
 * exclusões só são deduzidas de um par gravado pela mesma aba no mesmo instante.
 */
import type { CloudData } from "./model";

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type LocalCloudState = {
  v: 2;
  userId: string;
  rev: string;
  savedAt: number;
  base: CloudData;
  current: CloudData;
  /** Assinatura da base (versão do banco) e quando ela foi confirmada pelo banco. */
  baseHash?: string;
  baseAt?: number;
  /** Aba que gravou (para aplicar só o que ela mudou desde a última gravação vista). */
  tab?: string;
  /** Ordem das gravações daquela aba: gravação antiga ou repetida é ignorada. */
  seq?: number;
};

export const localStateKey = (userId: string) => `prospector:cloud-state:v2:user:${userId}`;
/** Formato anterior (base e cache em chaves separadas): nunca é usado como base. */
export const legacySnapshotKey = (userId: string) => `prospector:cloud-snapshot:v1:user:${userId}`;

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

export function isCloudData(value: unknown): value is CloudData {
  if (!isObject(value)) return false;
  const lists = ["leads", "followUps", "activities", "savedSearches", "sales", "contacted"];
  if (!lists.every((key) => Array.isArray(value[key]))) return false;
  const templates = value["templates"];
  return (
    typeof value["monthlySalesGoal"] === "number" &&
    isObject(value["profile"]) &&
    isObject(value["emails"]) &&
    isObject(templates) &&
    isObject(templates["overrides"]) &&
    Array.isArray(templates["custom"])
  );
}

export function newRev(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Revisão gravada numa chave (para reconhecer gravações de outra aba). */
export function revOf(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { rev?: unknown };
    return typeof parsed.rev === "string" ? parsed.rev : null;
  } catch {
    return null;
  }
}

/** Par válido da conta indicada; qualquer inconsistência devolve null (banco prevalece). */
export function readLocalState(storage: StorageLike, userId: string): LocalCloudState | null {
  return parseLocalState(storage.getItem(localStateKey(userId)), userId);
}

/** Mesmo critério de `readLocalState`, para o valor recebido num evento `storage`. */
export function parseLocalState(raw: string | null, userId: string): LocalCloudState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
  if (!isObject(parsed)) return null;
  if (parsed["v"] !== 2 || parsed["userId"] !== userId || typeof parsed["rev"] !== "string")
    return null;
  if (!isCloudData(parsed["base"]) || !isCloudData(parsed["current"])) return null;
  return parsed as unknown as LocalCloudState;
}

/** Grava base e atual juntos. Devolve a revisão gravada ou null se o navegador recusar. */
export function writeLocalState(
  storage: StorageLike,
  userId: string,
  base: CloudData,
  current: CloudData,
  meta: { baseHash: string; baseAt: number; tab: string; seq: number },
): string | null {
  const rev = newRev();
  const value: LocalCloudState = { v: 2, userId, rev, savedAt: Date.now(), base, current, ...meta };
  try {
    storage.setItem(localStateKey(userId), JSON.stringify(value));
    return rev;
  } catch {
    // Sem espaço: o par anterior continua coerente (mais antigo), nunca misturado.
    return null;
  }
}
