import { useState } from "react";
import { AlertTriangle, Cloud, CloudOff, HardDrive, Loader2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ImportPreview } from "@/features/cloud/local-import";
import { restoreInCloud, splitBackup } from "@/features/cloud/restore-flow";
import type { CompleteBackup } from "@/features/prospector/backup";
import { useProspector } from "@/features/prospector/store";
import { cn } from "@/lib/utils";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Linhas da prévia de importação, só com o que de fato muda na conta. */
export function previewLines(p: ImportPreview): string[] {
  const lines: string[] = [];
  if (p.newLeads) lines.push(plural(p.newLeads, "lead novo na carteira", "leads novos na carteira"));
  if (p.mergedLeads) lines.push(`${plural(p.mergedLeads, "lead já existente", "leads já existentes")} recebe${p.mergedLeads === 1 ? "" : "m"} anotações ou histórico (sem duplicar)`);
  if (p.leadsWithNotes) lines.push(plural(p.leadsWithNotes, "lead com anotações", "leads com anotações"));
  if (p.historyEntries) lines.push(plural(p.historyEntries, "registro de histórico", "registros de histórico"));
  if (p.followUps) lines.push(plural(p.followUps, "follow-up", "follow-ups"));
  if (p.sales) lines.push(plural(p.sales, "venda", "vendas"));
  if (p.savedSearches) lines.push(plural(p.savedSearches, "pesquisa salva", "pesquisas salvas"));
  if (p.contacted) lines.push(plural(p.contacted, "marca de empresa abordada", "marcas de empresas abordadas"));
  if (p.emails) lines.push(plural(p.emails, "e-mail preenchido", "e-mails preenchidos"));
  if (p.templates) lines.push("Modelos de mensagem personalizados");
  if (p.profile) lines.push("Nome e empresa do remetente");
  if (p.goal) lines.push("Meta mensal de vendas");
  return lines;
}

const BADGES = {
  saved: { icon: Cloud, label: "Salvo na nuvem", hint: "Seus dados estão salvos na sua conta e disponíveis em qualquer dispositivo.", tone: "text-primary border-primary/40 bg-primary/10" },
  saving: { icon: Loader2, label: "Salvando…", hint: "Enviando suas alterações para a conta.", tone: "text-muted-foreground border-border bg-muted/40" },
  offline: { icon: CloudOff, label: "Sem conexão", hint: "Suas alterações ficam guardadas aqui e serão enviadas quando a conexão voltar. Clique para tentar agora.", tone: "text-muted-foreground border-border bg-muted/40" },
  attention: { icon: AlertTriangle, label: "Itens não sincronizados", hint: "Alguns itens foram recusados pela conta e continuam só neste dispositivo; o restante está salvo. Eles serão reenviados quando você abrir o app novamente.", tone: "text-amber-600 border-amber-500/40 bg-amber-500/10 dark:text-amber-400" },
  error: { icon: CloudOff, label: "Falha ao salvar", hint: "Não foi possível salvar na conta. Clique para tentar novamente.", tone: "text-destructive border-destructive/40 bg-destructive/10" },
  local: { icon: HardDrive, label: "Só neste navegador", hint: "A sincronização com a conta ainda não está ativa neste servidor. Seus dados ficam salvos apenas neste navegador.", tone: "text-muted-foreground border-border bg-muted/40" },
} as const;

/** Indicador real do estado de gravação, no cabeçalho. */
export function CloudSyncBadge() {
  const { cloud } = useProspector();
  const key = cloud.mode === "local" ? "local" : cloud.status === "idle" ? "saved" : cloud.status;
  const badge = BADGES[key];
  const Icon = badge.icon;
  const actionable = key === "offline" || key === "error";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={actionable ? cloud.retry : undefined}
          aria-label={`${badge.label}. ${badge.hint}`}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors",
            badge.tone,
            actionable ? "cursor-pointer hover:bg-muted" : "cursor-default",
          )}
        >
          <Icon className={cn("size-3.5", key === "saving" && "animate-spin")} aria-hidden />
          <span className="hidden sm:inline">{badge.label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{badge.hint}</TooltipContent>
    </Tooltip>
  );
}

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { cloud } = useProspector();
  const [busy, setBusy] = useState(false);
  const preview = cloud.importState?.preview;
  const lines = preview ? previewLines(preview) : [];
  const confirm = async () => {
    setBusy(true);
    const ok = await cloud.importLocal();
    setBusy(false);
    if (ok) {
      toast.success("Dados importados para a sua conta.");
      onOpenChange(false);
    } else toast.error("Não foi possível concluir a importação agora. Nada foi apagado; tente novamente.");
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Importar dados deste navegador</DialogTitle>
          <DialogDescription>
            Confira o que será adicionado à sua conta. Empresas repetidas não são duplicadas e os dados deste navegador não são apagados.
          </DialogDescription>
        </DialogHeader>
        {lines.length ? (
          <ul className="space-y-2 rounded-xl border border-border bg-muted/30 p-4 text-sm text-foreground">
            {lines.map((line) => (
              <li key={line} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Não há nada novo para importar.</p>
        )}
        {preview?.skippedFollowUps ? (
          <p className="text-xs text-muted-foreground">
            {plural(preview.skippedFollowUps, "follow-up sem lead correspondente não será importado", "follow-ups sem lead correspondente não serão importados")}.
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void confirm()} disabled={busy || !lines.length}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <UploadCloud className="size-4" aria-hidden />}
            {busy ? "Importando…" : "Importar para a conta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type RestoreRequest = { backup: CompleteBackup; recovery: boolean } | null;

/** Restauração de backup com a conta sincronizada: prévia, confirmação e sucesso só ao concluir. */
export function RestoreBackupDialog({ request, onClose }: { request: RestoreRequest; onClose: () => void }) {
  const { cloud } = useProspector();
  const [busy, setBusy] = useState(false);
  const preview = request ? cloud.previewRestore(request.backup) : null;
  const lines = preview ? previewLines(preview) : [];
  const deviceItems = request ? Object.keys(splitBackup(request.backup).device.entries).length : 0;
  const confirm = async () => {
    if (!request) return;
    setBusy(true);
    const ok = await restoreInCloud(
      request.backup,
      { apply: cloud.applyRestore, storage: window.localStorage },
      { success: (m) => toast.success(m), failure: (m) => toast.error(m), reload: () => {} },
    );
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog open={!!request} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{request?.recovery ? "Recuperar dados anteriores na conta" : "Restaurar backup na conta"}</DialogTitle>
          <DialogDescription>
            Os itens do backup serão adicionados à sua conta e empresas repetidas serão mescladas. Nada que já está na conta é apagado ou substituído.
          </DialogDescription>
        </DialogHeader>
        {lines.length ? (
          <ul className="space-y-2 rounded-xl border border-border bg-muted/30 p-4 text-sm text-foreground">
            {lines.map((line) => (
              <li key={line} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhum dado novo para a conta neste backup.</p>
        )}
        {deviceItems ? <p className="text-xs text-muted-foreground">{plural(deviceItems, "preferência deste navegador também será aplicada", "preferências deste navegador também serão aplicadas")}.</p> : null}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void confirm()} disabled={busy || (!lines.length && !deviceItems)}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <UploadCloud className="size-4" aria-hidden />}
            {busy ? "Restaurando…" : "Restaurar na conta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Avisos no topo das páginas: modo local e oferta de importação (nunca automática). */
export function CloudNotices() {
  const { cloud } = useProspector();
  const [open, setOpen] = useState(false);
  if (cloud.mode === "local") {
    return (
      <div className="flex gap-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm" role="status">
        <HardDrive className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <p className="leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Sincronização com a conta ainda não ativada.</span> Seus dados continuam salvos apenas
          neste navegador. Quando a nuvem estiver ativa, você poderá importá-los para a sua conta.
        </p>
      </div>
    );
  }
  const offer = cloud.importState;
  if (!offer?.offered) return open ? <ImportDialog open={open} onOpenChange={setOpen} /> : null;
  const summary = previewLines(offer.preview).slice(0, 3).join(" · ");
  return (
    <>
      <div className="flex flex-col gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4 sm:flex-row sm:items-center" role="region" aria-label="Importar dados deste navegador">
        <UploadCloud className="hidden size-5 shrink-0 text-primary sm:block" aria-hidden />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium text-foreground">Encontramos dados salvos neste navegador</p>
          <p className="mt-0.5 text-muted-foreground">{summary}. Deseja levá-los para a sua conta?</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="ghost" onClick={cloud.dismissImport}>
            Agora não
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}>
            Revisar e importar
          </Button>
        </div>
      </div>
      <ImportDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Seção de Configurações: estado da nuvem e importação manual a qualquer momento. */
export function CloudDataPanel() {
  const { cloud } = useProspector();
  const [open, setOpen] = useState(false);
  const description =
    cloud.mode === "local"
      ? "A sincronização com a conta ainda não está ativa neste servidor. Seus dados ficam salvos apenas neste navegador."
      : "Leads, histórico, follow-ups, vendas, pesquisas salvas e preferências ficam na sua conta e aparecem em qualquer dispositivo.";
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <CloudSyncBadge />
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
      {cloud.mode === "cloud" ? (
        cloud.importState ? (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            <UploadCloud className="size-4" aria-hidden />
            Importar dados deste navegador
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Nenhum dado deste navegador pendente de importação.</p>
        )
      ) : null}
      <ImportDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
