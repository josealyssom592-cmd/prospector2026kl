/**
 * Isolamento dos dados locais por conta.
 *
 * Leads, follow-ups, vendas, registro de contatos, modelos de mensagem e o ponto
 * de recuperação ficam no localStorage. Sem escopo, duas contas no mesmo navegador
 * veriam a carteira uma da outra. Com uma sessão ativa, cada chave privada ganha o
 * sufixo `:user:<id>`; sem sessão (SSR e testes), a chave lógica é usada como está.
 */
export const PRIVATE_STORAGE_KEYS = [
  "prospector:v1",
  "prospector:contacted:v1",
  "prospector:templates:v1",
  "prospector:complete-recovery:v2",
] as const;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const USER_SUFFIX = ":user:";
let currentUserId: string | null = null;

export function setStorageUser(userId: string | null) {
  currentUserId = userId || null;
}

export function getStorageUser() {
  return currentUserId;
}

export function isPrivateStorageKey(key: string): boolean {
  return (PRIVATE_STORAGE_KEYS as readonly string[]).includes(key);
}

/** Chave física de uma chave lógica para a conta ativa. */
export function scopedKey(key: string, userId: string | null = currentUserId): string {
  return userId && isPrivateStorageKey(key) ? `${key}${USER_SUFFIX}${userId}` : key;
}

/** Dados de trabalho que ficam no Supabase quando a nuvem está ativa. */
export const CLOUD_BACKED_KEYS = ["prospector:v1", "prospector:contacted:v1", "prospector:templates:v1"] as const;
const CLOUD_SUFFIX = ":cloud";
export type DataMode = "local" | "cloud";
let dataMode: DataMode = "local";

export function setDataMode(mode: DataMode) {
  dataMode = mode;
}

export function getDataMode(): DataMode {
  return dataMode;
}

export function isCloudBackedKey(key: string): boolean {
  return (CLOUD_BACKED_KEYS as readonly string[]).includes(key);
}

/**
 * Chave física dos dados de trabalho. No modo nuvem o navegador guarda só um cache
 * (sufixo `:cloud`); os dados locais originais ficam intactos para a importação opcional.
 */
export function dataKey(key: string, userId: string | null = currentUserId): string {
  const base = scopedKey(key, userId);
  return dataMode === "cloud" && userId && isCloudBackedKey(key) ? `${base}${CLOUD_SUFFIX}` : base;
}

/**
 * Converte uma chave física na chave lógica da conta ativa.
 * Devolve `null` para dados de outra conta ou para dados legados não reivindicados
 * quando há uma conta ativa, para que nunca entrem no backup de outra pessoa.
 */
export function logicalKey(physical: string, userId: string | null = currentUserId): string | null {
  const marker = physical.indexOf(USER_SUFFIX);
  if (marker >= 0) {
    const base = physical.slice(0, marker);
    if (!isPrivateStorageKey(base)) return physical;
    return userId && physical === dataKey(base, userId) ? base : null;
  }
  if (isPrivateStorageKey(physical) && userId) return null;
  return physical;
}

/**
 * Importação local única: os dados gravados antes do login (sem escopo) passam
 * para a primeira conta que entrar neste navegador e saem da chave compartilhada,
 * para que nenhuma outra conta os receba depois. Dados já existentes da conta
 * nunca são sobrescritos: em conflito, a cópia legada é guardada em
 * `<chave da conta>:legacy`, fora do alcance das telas e do backup.
 * Devolve as chaves migradas.
 */
export function claimLegacyData(storage: StorageLike, userId: string): string[] {
  const moved: string[] = [];
  for (const key of PRIVATE_STORAGE_KEYS) {
    const legacy = storage.getItem(key);
    if (legacy === null) continue;
    const target = scopedKey(key, userId);
    const current = storage.getItem(target);
    if (current === null) {
      storage.setItem(target, legacy);
      moved.push(key);
    } else if (current !== legacy) {
      storage.setItem(`${target}:legacy`, legacy);
    }
    storage.removeItem(key);
  }
  return moved;
}

/** Caches de sessão sem dados exclusivos (a nuvem é a fonte): podem ser apagados ao sair. */
const SESSION_CACHE_KEYS = ["prospector:translations:v1"] as const;
let cloudSettled = false;

/** A sincronização informa quando não há alterações pendentes de envio à nuvem. */
export function setCloudSettled(settled: boolean) {
  cloudSettled = settled;
}

/**
 * Ao sair: apaga do navegador as cópias em cache da nuvem desta conta (só quando tudo já foi salvo,
 * para não perder alterações pendentes) e caches de sessão. Devolve as chaves removidas.
 */
export function clearAccountCaches(storage: StorageLike, userId: string | null, settled = cloudSettled): string[] {
  const removed: string[] = [];
  const drop = (key: string) => {
    if (storage.getItem(key) === null) return;
    storage.removeItem(key);
    removed.push(key);
  };
  for (const key of SESSION_CACHE_KEYS) drop(key);
  if (userId && settled) for (const key of CLOUD_BACKED_KEYS) drop(`${scopedKey(key, userId)}${CLOUD_SUFFIX}`);
  return removed;
}
