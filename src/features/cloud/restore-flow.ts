/**
 * Restauração de backup.
 * - Modo navegador: grava as chaves do backup neste navegador (com ponto de recuperação) e recarrega.
 * - Modo nuvem: os dados da conta do backup são MESCLADOS na conta (como a importação local),
 *   com prévia e confirmação; nada que já está na conta é apagado ou substituído.
 * Sucesso só é anunciado depois que a operação terminou de fato.
 */
import { isCloudBackedKey } from "@/features/auth/user-storage";
import { restoreCompleteBackup, type CompleteBackup } from "@/features/prospector/backup";
import { datasetFromEntries, planImport, type ImportPreview } from "./local-import";
import type { CloudData } from "./model";

export type RestoreUi = {
  success: (message: string) => void;
  failure: (message: string) => void;
  reload: () => void;
};

/** Separa os dados da conta (vão para a nuvem) das preferências deste navegador. */
export function splitBackup(backup: CompleteBackup): {
  account: CompleteBackup;
  device: CompleteBackup;
} {
  const account: Record<string, string> = {};
  const device: Record<string, string> = {};
  for (const [key, value] of Object.entries(backup.entries))
    (isCloudBackedKey(key) ? account : device)[key] = value;
  return {
    account: { ...backup, entries: account },
    device: { ...backup, entries: device },
  };
}

/** Resultado da restauração na conta (prévia), sem alterar nada. null = backup sem dados da conta. */
export function planCloudRestore(
  current: CloudData,
  backup: CompleteBackup,
  userId: string,
): { merged: CloudData; preview: ImportPreview } | null {
  const dataset = datasetFromEntries(splitBackup(backup).account.entries, userId);
  return dataset ? planImport(current, dataset.data) : null;
}

/** Aplica a mesclagem do backup pela sincronização. true = a conta confirmou o envio. */
export function applyCloudRestore(
  engine: { importData: (merged: CloudData) => Promise<boolean> },
  current: CloudData,
  backup: CompleteBackup,
  userId: string,
): Promise<boolean> {
  const plan = planCloudRestore(current, backup, userId);
  return plan ? engine.importData(plan.merged) : Promise.resolve(true);
}

export function restoreInBrowser(storage: Storage, backup: CompleteBackup, ui: RestoreUi): boolean {
  try {
    restoreCompleteBackup(storage, backup);
  } catch (error) {
    ui.failure(error instanceof Error ? error.message : "Não foi possível restaurar o backup.");
    return false;
  }
  ui.success("Backup restaurado. Recarregando o Prospector…");
  ui.reload();
  return true;
}

export async function restoreInCloud(
  backup: CompleteBackup,
  deps: { apply: (backup: CompleteBackup) => Promise<boolean>; storage: Storage },
  ui: RestoreUi,
): Promise<boolean> {
  let saved = false;
  try {
    saved = await deps.apply(backup);
  } catch {
    saved = false;
  }
  if (!saved) {
    ui.failure(
      "Não foi possível salvar o backup na sua conta agora. Nada da conta foi apagado; os itens do backup ficam neste dispositivo e serão enviados quando a conexão voltar.",
    );
    return false;
  }
  const { device } = splitBackup(backup);
  if (Object.keys(device.entries).length) {
    try {
      restoreCompleteBackup(deps.storage, device);
    } catch {
      ui.failure(
        "Os dados foram restaurados na sua conta, mas as preferências deste navegador não puderam ser aplicadas.",
      );
      return true;
    }
  }
  ui.success("Backup restaurado na sua conta. Os itens que já estavam nela foram mantidos.");
  return true;
}
