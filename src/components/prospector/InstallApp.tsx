import { useState } from "react";
import { CheckCircle2, Download, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useInstallApp } from "@/features/pwa/useInstallApp";

/**
 * Convite único: a faixa do topo (dispensável). Em Configurações fica só a opção de instalar,
 * sem convite, para quem dispensou a faixa. Instalado: apenas informa o estado.
 */
export function installSurfaces(state: { installed: boolean; dismissed: boolean; canPrompt: boolean }) {
  return {
    strip: !state.installed && !state.dismissed,
    settings: state.installed ? ("installed" as const) : state.canPrompt ? ("prompt" as const) : ("instructions" as const),
  };
}

/** Linha compacta em Configurações: instalar quando quiser, ou ver como instalar neste navegador. */
export function InstallAppSettings() {
  const { canPrompt, install, installed, instructions, dismissed } = useInstallApp();
  const [showHelp, setShowHelp] = useState(false);
  const mode = installSurfaces({ installed, dismissed, canPrompt }).settings;
  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        {mode === "installed" ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden /> : <Smartphone className="size-5 shrink-0 text-primary" aria-hidden />}
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-foreground">Aplicativo</h2>
          <p className="text-xs text-muted-foreground">{mode === "installed" ? "Você já está usando o aplicativo instalado." : "Instale o Prospector neste dispositivo para abrir mais rápido."}</p>
        </div>
        {mode === "installed" ? null : (
          <Button size="sm" variant="outline" onClick={() => (mode === "prompt" ? void install() : setShowHelp((v) => !v))} aria-expanded={mode === "instructions" ? showHelp : undefined}>
            <Download className="size-4" aria-hidden />
            {mode === "prompt" ? "Instalar" : "Como instalar"}
          </Button>
        )}
      </div>
      {showHelp && mode === "instructions" ? <p className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">{instructions}</p> : null}
    </Card>
  );
}

/** Faixa discreta no topo do sistema, dispensável e não repetitiva. */
export function InstallAppStrip() {
  const { canPrompt, install, installed, instructions, dismissed, dismiss } = useInstallApp();
  const [showHelp, setShowHelp] = useState(false);

  if (!installSurfaces({ installed, dismissed, canPrompt }).strip) return null;

  return (
    <div className="border-b border-border bg-muted/40 px-4 py-2">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
        <Smartphone className="size-4 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Instale o Prospector</span> — acesso rápido pelo celular.
        </p>
        <Button
          size="sm"
          onClick={() => {
            if (canPrompt) void install();
            else setShowHelp(true);
          }}
        >
          Instalar
        </Button>
        <Button size="sm" variant="ghost" onClick={dismiss}>
          Agora não
        </Button>
        <Button size="icon" variant="ghost" aria-label="Fechar aviso" onClick={dismiss}>
          <X className="size-4" aria-hidden />
        </Button>
        {showHelp && !canPrompt ? (
          <p className="w-full text-xs text-muted-foreground">{instructions}</p>
        ) : null}
      </div>
    </div>
  );
}
