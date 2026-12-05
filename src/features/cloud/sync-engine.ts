/**
 * Motor de sincronização de UMA sessão (um usuário, uma montagem da tela).
 *
 * - Toda tarefa assíncrona confere, antes e depois de cada requisição, se o motor
 *   continua vivo e se a sessão do Supabase ainda é deste usuário. Após `dispose()`
 *   (saída da conta, troca de usuário, tela fechada) nada mais é enviado, gravado
 *   no navegador ou aplicado à tela, e temporizadores pendentes são cancelados.
 * - A cópia local é um par coerente base + atual (ver local-state.ts).
 * - Linhas recusadas pelo banco ficam retidas e isoladas; o resto é gravado.
 */
import { shortHash, type CloudData } from "./model";
import { DELETE_MARK, isEmptyPlan, planSync, rebase, rowVersions } from "./plan";
import {
  applyPlan,
  classifyCloudError,
  CloudError,
  fetchCloudData,
  SyncCancelled,
  type CloudClient,
} from "./repository";
import {
  legacySnapshotKey,
  localStateKey,
  newRev,
  parseLocalState,
  readLocalState,
  writeLocalState,
  type LocalCloudState,
  type StorageLike,
} from "./local-state";

export type SyncStatus = "idle" | "saving" | "saved" | "attention" | "offline" | "error";
export type ConnectOutcome = "cloud" | "offline" | "schema" | "unavailable" | "cancelled";

export type EngineDeps = {
  userId: string;
  client: CloudClient;
  storage: StorageLike;
  /** Usuário da sessão Supabase atual (o JWT que acompanha as requisições). */
  sessionUserId: () => Promise<string | null>;
  /** Dados da conta como estão na tela agora. */
  read: () => CloudData;
  /**
   * Aplica dados da conta na tela. `basis` é a leitura usada para calculá-los: edições feitas
   * depois dela (ainda não refletidas em `read`) devem ser reaplicadas por cima (reconcile.ts).
   */
  write: (data: CloudData, basis: CloudData | null) => void;
  onStatus: (status: SyncStatus, held: number) => void;
  /** Dados recarregados da nuvem: reavaliar a oferta de importação. */
  onRemoteLoaded: () => void;
  notify: (message: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  retryDelays?: number[];
  debounceMs?: number;
};

const RETRY_DELAYS = [2_000, 5_000, 15_000, 30_000, 60_000];
const DEBOUNCE = 800;
/** Falhas que se resolvem sozinhas (conexão, sessão renovada, limite, servidor): repetir sempre. */
const TRANSIENT = new Set(["network", "auth", "rate", "server"]);
/** Falhas permanentes/desconhecidas: poucas tentativas automáticas, depois a pessoa decide. */
const MAX_PERMANENT_ATTEMPTS = 3;

export class CloudSyncEngine {
  private disposed = false;
  private enabled = false;
  private snapshot: CloudData | null = null;
  private loaded = false;
  private stale = false;
  private queue: Promise<unknown> = Promise.resolve();
  private timer: unknown = null;
  private attempt = 0;
  private ownRev: string | null = null;
  /** Assinatura da base (independe da ordem das listas) e quando o banco a confirmou. */
  private snapshotHash = "";
  private baseAt = 0;
  /** Última gravação desta aba (base + atual): estado igual não é regravado. */
  private lastWrite: string | null = null;
  /** Outra aba gravou depois da última gravação desta. */
  private foreignWrite = false;
  private lastForeignRev: string | null = null;
  /** Identifica esta aba no par gravado. */
  private readonly tabId = newRev();
  /** Último estado visto de cada outra aba: só o que ela mudou depois disso é aplicado aqui. */
  private readonly seenTabs = new Map<string, { seq: number; current: CloudData }>();
  private seq = 0;
  private permanentFailures = 0;
  private stuckNotified = false;
  /** Linhas recusadas nesta sessão (`tabela:chave` → versão): ficam na tela e fora do envio. */
  readonly held = new Map<string, string>();

  constructor(private readonly deps: EngineDeps) {}

  get isDisposed() {
    return this.disposed;
  }

  /** Encerra a sessão: tarefas em andamento param na próxima verificação. */
  dispose() {
    this.disposed = true;
    this.enabled = false;
    this.clearTimer();
  }

  private alive = () => {
    if (this.disposed) throw new SyncCancelled();
  };

  private async assertSession() {
    const current = await this.deps.sessionUserId();
    this.alive();
    if (current !== this.deps.userId)
      throw new CloudError("auth", null, "A sessão ativa pertence a outra conta.");
  }

  private stateHash(data: CloudData): string {
    const versions = [...rowVersions(this.deps.userId, data)].map(
      ([key, version]) => `${key}=${version}`,
    );
    return shortHash(versions.sort().join("\n"));
  }

  private setSnapshot(data: CloudData, at: number) {
    this.snapshot = data;
    this.snapshotHash = this.stateHash(data);
    this.baseAt = at;
  }

  private status(status: SyncStatus) {
    if (this.disposed) return;
    this.deps.onStatus(status === "saved" && this.held.size ? "attention" : status, this.held.size);
  }

  private enqueue<T>(task: () => Promise<T>, cancelled: T): Promise<T> {
    const run = this.queue.then(() => (this.disposed ? cancelled : task()));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private clearTimer() {
    if (this.timer === null) return;
    (this.deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>)))(this.timer);
    this.timer = null;
  }

  /** Mostra a última cópia coerente desta conta enquanto a nuvem carrega. */
  restoreCache(): boolean {
    if (this.disposed) return false;
    const { storage, userId } = this.deps;
    try {
      storage.removeItem(legacySnapshotKey(userId));
    } catch {
      /* Ignorado: a chave antiga nunca é lida. */
    }
    this.loaded = false;
    const pair = readLocalState(storage, userId);
    if (!pair) {
      // Sem par coerente não há base: a versão da conta prevalece e nada é excluído.
      this.snapshot = null;
      return false;
    }
    this.setSnapshot(pair.base, pair.baseAt ?? 0);
    this.ownRev = pair.rev;
    this.remember(pair);
    this.deps.write(pair.current, this.deps.read());
    return true;
  }

  /** Carrega a conta. "offline" = há cópia local e o envio fica pendente. */
  connect(): Promise<ConnectOutcome> {
    return this.enqueue<ConnectOutcome>(async () => {
      try {
        await this.loadRemote();
        this.enabled = true;
        this.resetFailures();
        this.status("saved");
        return "cloud";
      } catch (error) {
        if (error instanceof SyncCancelled || this.disposed) return "cancelled";
        const failure = classifyCloudError(error);
        if (failure.kind === "schema") return "schema";
        if (!this.snapshot) return "unavailable";
        this.enabled = true;
        this.status("offline");
        this.scheduleRetry();
        return "offline";
      }
    }, "cancelled");
  }

  /** Banco → tela, reaplicando por cima as alterações locais do mesmo par. */
  private async loadRemote() {
    await this.assertSession();
    const remote = await fetchCloudData(this.deps.client, this.deps.userId, this.alive);
    this.alive();
    await this.assertSession();
    const base = this.snapshot;
    const current = this.deps.read();
    const merged = base ? rebase(remote, base, current) : remote;
    this.setSnapshot(remote, Date.now());
    this.loaded = true;
    this.stale = false;
    this.deps.write(merged, current);
    this.persistLocal();
    this.deps.onRemoteLoaded();
  }

  /**
   * Grava o par base + atual desta aba (nunca sem base). Se nada mudou desde a última
   * gravação desta aba, não grava de novo: recarregar dados idênticos não acorda as outras abas.
   */
  persistLocal() {
    if (this.disposed || !this.snapshot) return;
    const current = this.deps.read();
    const signature = `${this.snapshotHash}|${shortHash(JSON.stringify(current))}`;
    if (signature === this.lastWrite && !this.foreignWrite) return;
    const rev = writeLocalState(this.deps.storage, this.deps.userId, this.snapshot, current, {
      baseHash: this.snapshotHash,
      baseAt: this.baseAt,
      tab: this.tabId,
      seq: this.seq + 1,
    });
    if (!rev) return;
    this.seq += 1;
    this.ownRev = rev;
    this.lastWrite = signature;
    this.foreignWrite = false;
  }

  /** Algo mudou na tela: guarda a cópia local e agenda o envio. */
  noteLocalChange() {
    if (this.disposed || !this.enabled) return;
    this.persistLocal();
    this.schedule();
  }

  schedule(delay = this.deps.debounceMs ?? DEBOUNCE) {
    if (this.disposed || !this.enabled) return;
    this.clearTimer();
    const set = this.deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
    this.timer = set(() => {
      this.timer = null;
      if (!this.disposed) void this.sync();
    }, delay);
  }

  private scheduleRetry() {
    const delays = this.deps.retryDelays ?? RETRY_DELAYS;
    const delay = delays[Math.min(this.attempt, delays.length - 1)] ?? 60_000;
    this.attempt += 1;
    this.schedule(delay);
  }

  private resetFailures() {
    this.attempt = 0;
    this.permanentFailures = 0;
    this.stuckNotified = false;
  }

  /** Pedido da pessoa (ou conexão de volta): novas tentativas, mesmo após falhas permanentes. */
  retryNow() {
    this.resetFailures();
    this.schedule(0);
  }

  /** Busca o que mudou em outro dispositivo/aba antes do próximo envio. */
  requestRefresh(delay = 0) {
    if (this.disposed || !this.enabled) return;
    this.stale = true;
    this.schedule(delay);
  }

  /**
   * Evento `storage`: outra aba gravou a cópia desta conta. Só busca o banco se ela conhece
   * uma versão do banco diferente e não mais antiga que a desta aba; repetições, gravações
   * antigas e gravações com a mesma base não geram consultas (sem ciclo entre abas).
   */
  onStorage(key: string | null, newValue: string | null) {
    if (this.disposed || key !== localStateKey(this.deps.userId)) return;
    const pair = parseLocalState(newValue, this.deps.userId);
    if (!pair || pair.rev === this.ownRev || pair.rev === this.lastForeignRev) return;
    this.lastForeignRev = pair.rev;
    const seen = pair.tab ? this.seenTabs.get(pair.tab) : undefined;
    if (seen && (pair.seq ?? 0) <= seen.seq) return; // gravação antiga ou repetida daquela aba
    this.foreignWrite = true;
    this.adoptForeign(pair);
    const baseHash = pair.baseHash ?? null;
    if (baseHash === this.snapshotHash) return;
    if (baseHash !== null && (pair.baseAt ?? 0) < this.baseAt) return;
    this.requestRefresh(this.deps.debounceMs ?? DEBOUNCE);
  }

  /**
   * Alterações locais (talvez ainda não enviadas, ex.: sem conexão) gravadas por outra aba
   * passam a fazer parte desta: o par seguinte desta aba as inclui, então nada se perde se a
   * outra for fechada. Só o que a outra mudou desde o último estado visto dela é aplicado,
   * sempre por rebase sobre o estado atual daqui (exclusões só das linhas que ela removeu).
   */
  private remember(pair: LocalCloudState) {
    if (pair.tab && pair.tab !== this.tabId)
      this.seenTabs.set(pair.tab, { seq: pair.seq ?? 0, current: pair.current });
  }

  private adoptForeign(pair: LocalCloudState) {
    if (pair.tab === this.tabId) return;
    const current = this.deps.read();
    if (!this.snapshot) {
      // Sem base própria nada local existe aqui ainda: o par da outra aba passa a ser o desta.
      this.setSnapshot(pair.base, pair.baseAt ?? 0);
      this.remember(pair);
      this.deps.write(pair.current, current);
      return;
    }
    const previous = (pair.tab && this.seenTabs.get(pair.tab)?.current) || pair.base;
    this.remember(pair);
    const merged = rebase(current, previous, pair.current);
    if (this.stateHash(merged) === this.stateHash(current)) return;
    this.deps.write(merged, current);
  }

  /** Retenção só vale para a mesma versão: item editado, mesclado ou removido volta a ser enviado. */
  private pruneHeld() {
    if (!this.held.size) return;
    const versions = rowVersions(this.deps.userId, this.deps.read());
    for (const [key, version] of [...this.held])
      if (version === DELETE_MARK ? versions.has(key) : versions.get(key) !== version)
        this.held.delete(key);
  }

  hasPending(): boolean {
    if (this.disposed || !this.enabled || !this.snapshot) return false;
    return !isEmptyPlan(planSync(this.deps.userId, this.snapshot, this.deps.read(), this.held));
  }

  /** Importação confirmada pela pessoa: aplica a mesclagem e envia. */
  importData(merged: CloudData): Promise<boolean> {
    if (this.disposed || !this.enabled) return Promise.resolve(false);
    this.deps.write(merged, this.deps.read());
    this.persistLocal();
    return this.sync();
  }

  sync(): Promise<boolean> {
    return this.enqueue(async () => {
      if (!this.enabled) return false;
      try {
        if (!this.loaded || this.stale) await this.loadRemote();
        this.pruneHeld();
        const target = this.deps.read();
        const plan = planSync(this.deps.userId, this.snapshot, target, this.held);
        if (isEmptyPlan(plan)) {
          this.resetFailures();
          this.persistLocal();
          this.status("saved");
          return true;
        }
        this.status("saving");
        await this.assertSession();
        const { failed } = await applyPlan(this.deps.client, this.deps.userId, plan, this.alive);
        this.alive();
        this.resetFailures();
        if (!failed.length && !this.held.size) {
          this.setSnapshot(target, Date.now());
          this.persistLocal();
          this.status("saved");
          return true;
        }
        for (const row of failed) this.held.set(row.key, row.version);
        // O banco já tem as linhas aceitas. Com linhas retidas, a base volta a ser o que o
        // banco de fato guarda; as retidas continuam na tela como alterações locais e um
        // conflito de empresa duplicada vira mesclagem no registro da conta.
        await this.loadRemote();
        this.pruneHeld();
        if (failed.length) {
          const conflicts = failed.some((row) => row.kind === "conflict");
          this.deps.notify(
            conflicts
              ? "Uma empresa já estava salva na sua conta (talvez em outro dispositivo). Os dados foram mesclados no registro existente."
              : `${failed.length === 1 ? "Um item não pôde ser salvo" : `${failed.length} itens não puderam ser salvos`} na conta. Suas outras alterações foram salvas; ${failed.length === 1 ? "ele continua" : "eles continuam"} neste dispositivo.`,
          );
          this.schedule(0);
        }
        this.status("saved");
        return true;
      } catch (error) {
        if (error instanceof SyncCancelled || this.disposed) return false;
        const failure = classifyCloudError(error);
        // Nada é descartado: as alterações seguem no par local até serem aceitas.
        if (TRANSIENT.has(failure.kind)) {
          this.status(failure.kind === "network" || failure.kind === "auth" ? "offline" : "error");
          this.scheduleRetry();
          return false;
        }
        this.permanentFailures += 1;
        this.status("error");
        if (this.permanentFailures < MAX_PERMANENT_ATTEMPTS) this.scheduleRetry();
        else if (!this.stuckNotified) {
          this.stuckNotified = true;
          this.deps.notify(
            failure.kind === "forbidden"
              ? "A conta recusou o salvamento por falta de permissão. Suas alterações continuam guardadas neste dispositivo; saia e entre novamente e toque em “Falha ao salvar” para tentar de novo."
              : `Não foi possível salvar na conta (erro ${failure.code ?? "desconhecido"}). Suas alterações continuam guardadas neste dispositivo. Toque em “Falha ao salvar” para tentar de novo; se persistir, exporte um backup em Configurações.`,
          );
        }
        return false;
      }
    }, false);
  }
}
