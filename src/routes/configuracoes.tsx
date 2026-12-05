import { type ReactNode, useEffect, useState } from "react";
import { createCompleteBackup, parseBackup, recoveryStorageKey, type CompleteBackup } from "@/features/prospector/backup";
import { restoreInBrowser } from "@/features/cloud/restore-flow";
import { useAuth } from "@/features/auth/AuthProvider";
import { AUTH_ROUTES } from "@/features/auth/auth-core";
import { ACCENTS, applyAccent, readAccent, type AccentId } from "@/features/prospector/accent";
import { HUDS, applyHud, readHud, type HudId } from "@/features/prospector/hud";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Computer, Download, KeyRound, LogOut, Moon, Smartphone, Sun, Upload } from "lucide-react";
import { useDisplayMode, type DisplayMode } from "@/components/prospector/AppShell";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { InstallAppSettings } from "@/components/prospector/InstallApp";
import { toCsv } from "@/features/prospector/generators";
import { useProspector } from "@/features/prospector/store";
import { CloudDataPanel, RestoreBackupDialog, type RestoreRequest } from "@/components/cloud/CloudPanels";
import { PageHeader, SourceNotice } from "@/features/prospector/ui";
import { Textarea } from "@/components/ui/textarea";
import { buildMessages, buildSecondMessages } from "@/features/prospector/generators";
import {
  BUILTIN_STYLES, TEMPLATE_VARIABLES, deleteCustom, restoreBuiltin, saveCustom, saveOverride, useTemplatesState,
  type BuiltinKey,
} from "@/features/prospector/templates";
import type { Business } from "@/types";
import { ReopenOnboardingButton } from "@/components/prospector/OnboardingCard";
import { DeleteAccountSection } from "@/components/prospector/DeleteAccountSection";

export const Route = createFileRoute("/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações | Prospector" },
      {
        name: "description",
        content: "Ajuste tema, preferências de busca, exportação de dados e origem das informações de empresas.",
      },
      { property: "og:title", content: "Configurações | Prospector" },
      { property: "og:description", content: "Tema, preferências de busca e exportação dos seus leads." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Configuracoes,
});

function AccountSection() {
  const { user, signOut } = useAuth();
  return (
    <Section
      title="Conta"
      description="Seus leads, follow-ups e vendas ficam vinculados a esta conta."
    >
      <p className="text-sm text-muted-foreground">
        Conectado como{" "}
        <span className="break-all font-medium text-foreground">{user?.email ?? "sua conta"}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link to={AUTH_ROUTES.resetPassword}>
            <KeyRound className="size-4" aria-hidden />
            Alterar senha
          </Link>
        </Button>
        <Button variant="outline" size="sm" onClick={() => void signOut()}>
          <LogOut className="size-4" aria-hidden />
          Sair da conta
        </Button>
      </div>
    </Section>
  );
}

function CloudSection() {
  return (
    <Section title="Dados na nuvem" description="Onde seus dados ficam salvos e importação dos dados guardados neste navegador.">
      <CloudDataPanel />
    </Section>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card className="gap-5 p-5 sm:p-6">
      <div className="border-b border-border/70 pb-4">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {children}
    </Card>
  );
}

function Pref({
  id,
  label,
  defaultChecked = false,
}: {
  id: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id} className="text-sm font-normal">
        {label}
      </Label>
      <Switch id={id} defaultChecked={defaultChecked} />
    </div>
  );
}

function Configuracoes() {
  const { leads, profile, setProfile, cloud } = useProspector();
  const { mode, selectMode } = useDisplayMode();
  const [pendingMode, setPendingMode] = useState<DisplayMode | null>(null);
  const activeMode = pendingMode ?? mode;

  const downloadBackup = () => {
    try {
      const backup = createCompleteBackup(window.localStorage);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url;
      a.download = `prospector-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(url);
      toast.success("Backup completo baixado. Nenhuma sessão de acesso foi incluída.");
    } catch { toast.error("Não foi possível criar o backup; os dados locais foram preservados."); }
  };

  const [restoreRequest, setRestoreRequest] = useState<RestoreRequest>(null);
  // Modo navegador grava aqui e recarrega; com a conta sincronizada, prévia e mesclagem na conta.
  const startRestore = (backup: CompleteBackup, recovery: boolean) => {
    if (cloud.mode === "cloud") return setRestoreRequest({ backup, recovery });
    if (cloud.mode !== "local") return void toast.error("Aguarde a conexão com a sua conta para restaurar o backup.");
    restoreInBrowser(window.localStorage, backup, { success: (m) => toast.success(m), failure: (m) => toast.error(m), reload: () => window.location.reload() });
  };
  const restoreBackup = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 20_000_000) throw new Error("Backup excede 20 MB.");
      startRestore(parseBackup(await file.text()), false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível restaurar o backup.");
    }
  };

  const setTheme = (dark: boolean) => {
    document.documentElement.classList.toggle("dark", dark);
  };

  const exportAll = () => {
    if (leads.length === 0) {
      toast.error("Nenhum lead salvo para exportar.");
      return;
    }
    const url = URL.createObjectURL(new Blob([toCsv(leads)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "prospector-backup.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Backup exportado.");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" subtitle="Aparência, preferências e seus dados." />

      <InstallAppSettings />

      <Section title="Tutorial" description="Reabra o checklist de primeiros passos. O progresso fica salvo na sua conta.">
        <ReopenOnboardingButton />
      </Section>
      <Section title="Modo de exibição" description="Você pode mudar esse modo quando quiser.">
        <div className="grid gap-3 sm:grid-cols-2">
          {([{ value: "desktop", label: "Modo PC", Icon: Computer }, { value: "mobile", label: "Modo celular", Icon: Smartphone }] as const).map(({ value, label, Icon }) => <button key={value} type="button" aria-pressed={activeMode === value} onClick={() => setPendingMode(value)} className={`flex min-h-16 items-center gap-3 rounded-lg border p-4 text-left ${activeMode === value ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/50"}`}><Icon className="size-5 text-primary" /><span className="font-medium">{label}</span></button>)}
        </div>
        {pendingMode && pendingMode !== mode ? <Button onClick={() => { selectMode(pendingMode); setPendingMode(null); }}>Aplicar modo</Button> : null}
      </Section>


      <Section title="Preferências de prospecção" description="Aplicadas às próximas buscas nesta sessão.">
        <div className="space-y-3">
          <Pref id="pref-sem-site" label="Priorizar empresas sem site informado" defaultChecked />
          <Pref id="pref-telefone" label="Exigir telefone nos resultados" />
          <Pref id="pref-mapa" label="Mostrar mapa dos resultados" defaultChecked />
        </div>
      </Section>

      <Section
        title="Identificação nas mensagens e sites"
        description="Esses dados personalizam suas abordagens e os projetos de site gerados."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="personal-name">Nome pessoal</Label>
            <Input
              id="personal-name"
              value={profile.personalName}
              placeholder="Seu nome"
              onChange={(event) => setProfile({ ...profile, personalName: event.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="company-name">Nome da minha empresa (opcional)</Label>
            <Input
              id="company-name"
              value={profile.companyName}
              maxLength={200}
              placeholder="Deixe em branco se não quiser usar"
              onChange={(event) => setProfile({ ...profile, companyName: event.target.value })}
            />
            <div className="flex items-center gap-2 pt-1">
              <Switch
                id="include-company"
                checked={!!profile.includeCompany}
                disabled={!profile.companyName.trim()}
                onCheckedChange={(on) => setProfile({ ...profile, includeCompany: on })}
              />
              <Label htmlFor="include-company" className="text-sm font-normal">Incluir o nome da minha empresa nas mensagens</Label>
            </div>
            <p className="text-xs text-muted-foreground">É a sua empresa (quem prospecta), não a empresa pesquisada. Desligado ou em branco: as mensagens não mostram nenhuma empresa sua.</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">As alterações são salvas automaticamente neste navegador.</p>
      </Section>

      <AccountSection />
      <CloudSection />
      <TemplatesSection />

      <AppearanceSection />
      <AccentSection />

      <Section title="Seus dados" description="Faça um backup recuperável dos dados deste navegador quando precisar.">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={downloadBackup}>
            <Download className="size-4" aria-hidden />
            Baixar backup recuperável
          </Button>
          <Button variant="outline" size="sm" onClick={() => document.getElementById("prospector-backup-file")?.click()}>
            <Upload className="size-4" aria-hidden />
            Restaurar backup
          </Button>
          <Button variant="outline" size="sm" onClick={() => {
            try {
              const raw = window.localStorage.getItem(recoveryStorageKey());
              if (!raw) return void toast.error("Nenhuma restauração anterior disponível.");
              startRestore(parseBackup(raw), true);
            } catch { toast.error("Não foi possível recuperar os dados anteriores."); }
          }}>Recuperar antes da restauração</Button>
          <input id="prospector-backup-file" type="file" accept="application/json,.json" className="hidden" onChange={(event) => { void restoreBackup(event.target.files?.[0]); event.currentTarget.value = ""; }} />
          <RestoreBackupDialog request={restoreRequest} onClose={() => setRestoreRequest(null)} />
          <Button variant="outline" size="sm" onClick={exportAll}>
            <Download className="size-4" aria-hidden />
            Exportar leads em CSV
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{leads.length} leads neste navegador. O backup não apaga os dados locais.</p>
      </Section>

      <Section title="Excluir conta" description="Exclusão definitiva da conta e de todos os dados vinculados.">
        <DeleteAccountSection />
      </Section>
      <Section title="Origem dos dados" description="De onde vêm as informações das empresas.">
        <SourceNotice />
      </Section>
    </div>
  );
}

function AccentSection() {
  const [accent, setAccent] = useState<AccentId>("carmesim");
  useEffect(() => setAccent(readAccent()), []);
  return (
    <Section title="Cor de destaque" description="Troca a cor dos botões, menu e gráficos.">
      <div className="flex flex-wrap gap-2">
        {ACCENTS.map((a) => (
          <button key={a.id} type="button" onClick={() => { applyAccent(a.id); setAccent(a.id); }} aria-pressed={accent === a.id}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-all ${accent === a.id ? "border-foreground/60 bg-accent" : "border-border hover:border-foreground/30"}`}>
            <span className="size-4 rounded-full" style={{ background: `linear-gradient(135deg, oklch(0.63 0.24 ${a.hue}), oklch(0.33 0.14 ${a.hue}))` }} aria-hidden />
            {a.label}
          </button>
        ))}
      </div>
    </Section>
  );
}

const HUD_PREVIEW: Record<HudId, { bg: string; side: string; card: string; line: string; btn: string }> = {
  leve: { bg: "#141414", side: "#5a1a14", card: "#232323", line: "#3a3a3a", btn: "#d9342b" },
  futurista: { bg: "#0a0a0a", side: "linear-gradient(#d9342b,#5a1a14)", card: "rgba(60,30,28,.6)", line: "#5a2a25", btn: "linear-gradient(135deg,#e5483d,#5a1a14)" },
  antiga: { bg: "#f6f8fa", side: "#ffffff", card: "#ffffff", line: "#dde3e8", btn: "#0b6fa4" },
};

function AppearanceSection() {
  const [hud, setHud] = useState<HudId>("leve");
  useEffect(() => setHud(readHud()), []);
  return (
    <Section title="Aparência" description="Escolha o visual do app. A troca vale na hora, em todas as telas.">
      <div className="grid gap-3 sm:grid-cols-3">
        {HUDS.map((h) => {
          const p = HUD_PREVIEW[h.id];
          const active = hud === h.id;
          return (
            <button key={h.id} type="button" aria-pressed={active} onClick={() => { applyHud(h.id); setHud(h.id); }}
              className={`rounded-2xl border p-2 text-left transition-colors duration-150 ${active ? "border-primary ring-2 ring-primary/40" : "border-border hover:border-foreground/30"}`}>
              <div className="flex h-20 overflow-hidden rounded-xl border border-border" style={{ background: p.bg }} aria-hidden>
                <div className="w-5" style={{ background: p.side, borderRight: `1px solid ${p.line}` }} />
                <div className="flex flex-1 flex-col gap-1.5 p-2">
                  <div className="h-6 rounded-md" style={{ background: p.card, border: `1px solid ${p.line}` }} />
                  <div className="h-6 rounded-md" style={{ background: p.card, border: `1px solid ${p.line}` }} />
                  <div className="h-2 w-10 rounded-full" style={{ background: p.btn }} />
                </div>
              </div>
              <p className="mt-2 text-sm font-semibold">{h.label}{h.id === "leve" ? " (padrão)" : ""}</p>
              <p className="text-xs text-muted-foreground">{h.description}</p>
            </button>
          );
        })}
      </div>
    </Section>
  );
}

/** Empresa-exemplo só para mostrar o texto padrão com variáveis no editor. */
const SAMPLE = {
  id: "", name: "{empresa}", category: "{categoria}", city: "{cidade}", neighborhood: "{bairro}", state: "",
  rating: null, reviews: null, website: null, phone: null, address: null,
} as unknown as Business;
const SAMPLE_PROFILE = { personalName: "{meu_nome}", companyName: "{minha_empresa}" };

function TemplatesSection() {
  const state = useTemplatesState();
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");

  const open = (key: string) => {
    if (key.startsWith("custom:")) {
      const c = state.custom.find((t) => `custom:${t.id}` === key);
      setTitle(c?.title ?? "Novo modelo"); setFirst(c?.first ?? ""); setSecond(c?.second ?? "");
    } else {
      const k = key as BuiltinKey;
      const o = state.overrides[k];
      setTitle(o?.title || BUILTIN_STYLES.find((b) => b.key === k)!.label);
      setFirst(o?.first || buildMessages(SAMPLE, SAMPLE_PROFILE)[k]);
      setSecond(o?.second || buildSecondMessages(SAMPLE, SAMPLE_PROFILE)[k]);
    }
    setEditing(key);
  };

  const save = () => {
    if (!editing) return;
    if (!first.trim()) { toast.error("A 1ª mensagem não pode ficar vazia."); return; }
    if (editing.startsWith("custom:")) saveCustom({ id: editing.slice(7), title: title.trim() || "Modelo sem nome", first, second });
    else saveOverride(editing as BuiltinKey, { title: title.trim(), first, second });
    toast.success("Modelo salvo. Já vale em todas as telas de abordagem.");
    setEditing(null);
  };

  const rows = [
    ...BUILTIN_STYLES.map((b) => ({ key: b.key as string, label: state.overrides[b.key]?.title || b.label, custom: false, edited: !!state.overrides[b.key] })),
    ...state.custom.map((c) => ({ key: `custom:${c.id}`, label: c.title, custom: true, edited: false })),
  ];

  return (
    <Section title="Modelos de Abordagem" description="Edite os textos usados em Abordar empresa, mensagens em lote e Trabalhar leads salvos.">
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{r.label}</p>
              <p className="text-xs text-muted-foreground">{r.custom ? "Personalizado" : r.edited ? "Padrão editado" : "Padrão original"}</p>
            </div>
            <div className="flex flex-wrap justify-end gap-1">
              <Button size="sm" variant="outline" onClick={() => open(r.key)}>Editar</Button>
              {!r.custom && r.edited ? (
                <Button size="sm" variant="ghost" onClick={() => { restoreBuiltin(r.key as BuiltinKey); toast.success("Texto original restaurado."); }}>Restaurar</Button>
              ) : null}
              {r.custom ? (
                <Button size="sm" variant="ghost" onClick={() => { deleteCustom(r.key.slice(7)); if (editing === r.key) setEditing(null); toast.success("Modelo excluído."); }}>Excluir</Button>
              ) : null}
            </div>
          </div>
        ))}
        <Button variant="outline" className="w-full sm:w-auto" onClick={() => { const id = `${Date.now()}`; setTitle("Novo modelo"); setFirst(""); setSecond(""); setEditing(`custom:${id}`); }}>
          Criar novo modelo
        </Button>
      </div>

      {editing ? (
        <div className="mt-4 space-y-3 rounded-xl border border-border p-3">
          <div className="space-y-1">
            <Label htmlFor="tpl-title">Nome da abordagem</Label>
            <Input id="tpl-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tpl-first">1ª mensagem — abertura</Label>
            <Textarea id="tpl-first" rows={4} value={first} onChange={(e) => setFirst(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tpl-second">2ª mensagem — apresentação</Label>
            <Textarea id="tpl-second" rows={6} value={second} onChange={(e) => setSecond(e.target.value)} />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Variáveis trocadas pelos dados de cada lead: {TEMPLATE_VARIABLES.map((v) => `${v.tag} (${v.label.toLowerCase()})`).join(", ")}.
            Enquanto um modelo padrão não for editado, ele continua montado automaticamente com nota, avaliações e situação do site.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save}>Salvar</Button>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
          </div>
        </div>
      ) : null}
    </Section>
  );
}
