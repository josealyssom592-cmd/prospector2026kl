/**
 * Persistência real no Supabase para o ProspectorProvider.
 *
 * - O Supabase é a fonte oficial; o navegador guarda um par coerente base + atual
 *   (local-state.ts) para abrir rápido e não perder alterações sem conexão.
 * - Cada montagem/conta tem seu próprio motor (sync-engine.ts), descartado ao sair,
 *   trocar de conta ou fechar a tela: nada de uma sessão alcança a seguinte.
 * - Se o banco ainda não tiver as tabelas da Fase 1, o app continua no modo local de antes.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { toast } from "sonner";
import { dataKey, setCloudSettled, setDataMode } from "@/features/auth/user-storage";
import type { CompleteBackup } from "@/features/prospector/backup";
import {
  readContacted,
  replaceContacted,
  subscribeContacted,
} from "@/features/prospector/contacted";
import { parsePersisted, type Persisted } from "@/features/prospector/persisted";
import {
  readTemplates,
  refreshTemplates,
  replaceTemplates,
  subscribeTemplates,
} from "@/features/prospector/templates";
import { supabase } from "@/integrations/supabase/client";
import {
  hasImportableChanges,
  planImport,
  readImportRecord,
  readLocalDataset,
  writeImportRecord,
  type ImportPreview,
} from "./local-import";
import type { CloudData } from "./model";
import type { CloudClient } from "./repository";
import { applyCloudRestore, planCloudRestore } from "./restore-flow";
import { reconcileSlices, slicesOf } from "./reconcile";
import { CloudSyncEngine, type SyncStatus } from "./sync-engine";

export type { SyncStatus } from "./sync-engine";
export type CloudMode = "loading" | "cloud" | "local" | "unavailable";
export type CloudImportState = { preview: ImportPreview; offered: boolean } | null;
export type CloudApi = {
  mode: CloudMode;
  status: SyncStatus;
  /** Itens recusados pelo banco nesta sessão (ficam só neste dispositivo). */
  held: number;
  retry: () => void;
  importState: CloudImportState;
  importLocal: () => Promise<boolean>;
  dismissImport: () => void;
  /** Prévia da restauração de backup na conta (mesclagem; nada é apagado). */
  previewRestore: (backup: CompleteBackup) => ImportPreview | null;
  /** Mescla o backup na conta. true = a conta confirmou o envio. */
  applyRestore: (backup: CompleteBackup) => Promise<boolean>;
};

const STORAGE_KEY = "prospector:v1";
const REFRESH_INTERVAL = 30_000;
const client = supabase as unknown as CloudClient;

function toCloudData(state: Persisted): CloudData {
  return {
    leads: state.leads,
    followUps: state.followUps,
    activities: state.activities,
    savedSearches: state.savedSearches,
    sales: state.sales,
    monthlySalesGoal: state.monthlySalesGoal,
    profile: state.profile,
    emails: state.emails,
    templates: readTemplates(),
    contacted: [...readContacted()],
  };
}

export function useCloudPersistence(
  userId: string,
  state: Persisted,
  setState: Dispatch<SetStateAction<Persisted>>,
) {
  const [mode, setModeState] = useState<CloudMode>("loading");
  const [status, setStatus] = useState<SyncStatus>("idle");
  const [held, setHeld] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [importState, setImportState] = useState<CloudImportState>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const modeRef = useRef<CloudMode>("loading");
  const engineRef = useRef<CloudSyncEngine | null>(null);
  const restartRef = useRef<() => void>(() => {});
  const lastRefreshRef = useRef(0);

  const setMode = useCallback((next: CloudMode) => {
    modeRef.current = next;
    setModeState(next);
  }, []);

  const readData = useCallback(() => toCloudData(stateRef.current), []);

  const writeData = useCallback(
    (data: CloudData, basis: CloudData | null) => {
      // Leitura imediata coerente com o par gravado em seguida pelo motor.
      stateRef.current = { ...stateRef.current, ...slicesOf(data) };
      // Edições ainda na fila do React (feitas depois da leitura do motor) são reaplicadas.
      setState((prev) => ({ ...prev, ...reconcileSlices(prev, data, basis) }));
      replaceTemplates(data.templates);
      replaceContacted(data.contacted);
    },
    [setState],
  );

  const evaluateImport = useCallback(() => {
    const dataset = readLocalDataset(window.localStorage, userId);
    if (!dataset) return setImportState(null);
    const { preview } = planImport(readData(), dataset.data);
    if (!hasImportableChanges(preview)) return setImportState(null);
    const record = readImportRecord(window.localStorage, userId);
    setImportState({ preview, offered: record?.hash !== dataset.hash });
  }, [readData, userId]);

  // Um motor por conta e por montagem. A limpeza o descarta antes de qualquer outra conta começar.
  useEffect(() => {
    if (!userId) {
      setMode("local");
      setHydrated(true);
      return;
    }
    let active = true;
    setDataMode("cloud");
    refreshTemplates();
    const engine = new CloudSyncEngine({
      userId,
      client,
      storage: window.localStorage,
      sessionUserId: async () => (await supabase.auth.getSession()).data.session?.user.id ?? null,
      read: readData,
      write: (data, basis) => {
        if (active) writeData(data, basis);
      },
      onStatus: (next, count) => {
        if (!active) return;
        setStatus(next);
        setHeld(count);
        setCloudSettled(next === "saved" && count === 0);
      },
      onRemoteLoaded: () => {
        if (active) evaluateImport();
      },
      notify: (message) => {
        if (active) toast.error(message);
      },
    });
    engineRef.current = engine;

    const start = async () => {
      // A seleção temporária vem do cache do store; os dados da conta, só do par coerente.
      const selection = parsePersisted(window.localStorage.getItem(dataKey(STORAGE_KEY))).selection;
      stateRef.current = { ...stateRef.current, selection };
      setState((prev) => ({ ...prev, selection }));
      if (engine.restoreCache()) setHydrated(true);
      setMode("loading");
      const outcome = await engine.connect();
      if (!active || outcome === "cancelled") return;
      if (outcome === "schema") {
        // Banco sem a migração 0008: mantém o funcionamento local de antes.
        engine.dispose();
        setDataMode("local");
        refreshTemplates();
        const local = parsePersisted(window.localStorage.getItem(dataKey(STORAGE_KEY)));
        stateRef.current = local;
        setState(local);
        setMode("local");
        setHydrated(true);
        return;
      }
      if (outcome === "unavailable") {
        setMode("unavailable");
        return;
      }
      setMode("cloud");
      setHydrated(true);
      evaluateImport();
      engine.schedule(0);
    };
    restartRef.current = () => void start();
    void start();
    return () => {
      active = false;
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
      restartRef.current = () => {};
      setDataMode("local");
    };
    // Reinicia só ao trocar de conta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Cada alteração (carteira, CRM, modelos, empresas abordadas) guarda o par e agenda o envio.
  useEffect(() => {
    if (hydrated && modeRef.current === "cloud") engineRef.current?.noteLocalChange();
  }, [state, hydrated]);
  useEffect(() => {
    const onChange = () => {
      if (modeRef.current === "cloud") engineRef.current?.noteLocalChange();
    };
    const offTemplates = subscribeTemplates(onChange);
    const offContacted = subscribeContacted(onChange);
    return () => {
      offTemplates();
      offContacted();
    };
  }, []);

  // Conexão de volta, aba visível de novo ou outra aba gravando: reenvia pendências e atualiza a base.
  useEffect(() => {
    const onOnline = () => engineRef.current?.retryNow();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || modeRef.current !== "cloud") return;
      if (Date.now() - lastRefreshRef.current < REFRESH_INTERVAL) return;
      lastRefreshRef.current = Date.now();
      engineRef.current?.requestRefresh();
    };
    const onStorage = (event: StorageEvent) =>
      engineRef.current?.onStorage(event.key, event.newValue);
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!engineRef.current?.hasPending()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  const importLocal = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || modeRef.current !== "cloud") return false;
    const dataset = readLocalDataset(window.localStorage, userId);
    if (!dataset) return false;
    const { merged } = planImport(readData(), dataset.data);
    const ok = await engine.importData(merged);
    if (ok && !engine.isDisposed) {
      writeImportRecord(window.localStorage, userId, dataset.hash, "imported");
      evaluateImport();
    }
    return ok;
  }, [evaluateImport, readData, userId]);

  const dismissImport = useCallback(() => {
    const dataset = readLocalDataset(window.localStorage, userId);
    if (dataset) writeImportRecord(window.localStorage, userId, dataset.hash, "dismissed");
    setImportState((prev) => (prev ? { ...prev, offered: false } : prev));
  }, [userId]);

  const previewRestore = useCallback(
    (backup: CompleteBackup) => planCloudRestore(readData(), backup, userId)?.preview ?? null,
    [readData, userId],
  );

  const applyRestore = useCallback(
    async (backup: CompleteBackup) => {
      const engine = engineRef.current;
      if (!engine || modeRef.current !== "cloud") return false;
      return applyCloudRestore(engine, readData(), backup, userId);
    },
    [readData, userId],
  );

  const retry = useCallback(() => {
    if (modeRef.current === "unavailable") restartRef.current();
    else engineRef.current?.retryNow();
  }, []);

  const api = useMemo<CloudApi>(
    () => ({
      mode,
      status,
      held,
      retry,
      importState,
      importLocal,
      dismissImport,
      previewRestore,
      applyRestore,
    }),
    [
      mode,
      status,
      held,
      retry,
      importState,
      importLocal,
      dismissImport,
      previewRestore,
      applyRestore,
    ],
  );
  return { hydrated, cloud: api };
}
