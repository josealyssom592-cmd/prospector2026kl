import { useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff, Loader2, Target } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Moldura das telas públicas de autenticação (fora do AppShell). */
export function AuthLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string | undefined;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex items-center gap-3">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-brand text-primary-foreground shadow-glow"
            aria-hidden
          >
            <Target className="size-5" />
          </span>
          <span className="leading-tight">
            <span className="block text-base font-bold tracking-[-0.02em] text-foreground">
              PROSPECTOR
            </span>
            <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              Apex SLS
            </span>
          </span>
        </div>
        <section
          className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-7"
          aria-labelledby="auth-title"
        >
          <h1 id="auth-title" className="text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {description ? (
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
          <div className="mt-6">{children}</div>
        </section>
        {footer ? (
          <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div>
        ) : null}
      </div>
    </main>
  );
}

export function AuthForm({
  onSubmit,
  children,
  label,
}: {
  onSubmit: () => void | Promise<void>;
  children: ReactNode;
  label: string;
}) {
  const handle = (event: FormEvent) => {
    event.preventDefault();
    void onSubmit();
  };
  return (
    <form className="space-y-4" onSubmit={handle} aria-label={label} noValidate>
      {children}
    </form>
  );
}

export function AuthField({
  id,
  label,
  type = "text",
  value,
  onChange,
  autoComplete,
  hint,
  autoFocus,
}: {
  id: string;
  label: string;
  type?: "text" | "email" | "password";
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string | undefined;
  hint?: string | undefined;
  autoFocus?: boolean | undefined;
}) {
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          name={id}
          type={isPassword && visible ? "text" : type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={cn("h-11", isPassword && "pr-11")}
          required
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
            aria-pressed={visible}
          >
            {visible ? (
              <EyeOff className="size-4" aria-hidden />
            ) : (
              <Eye className="size-4" aria-hidden />
            )}
          </button>
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function AuthAlert({
  tone = "error",
  children,
}: {
  tone?: "error" | "success" | "info";
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-lg border px-3 py-2.5 text-sm leading-relaxed",
        tone === "error" && "border-destructive/40 bg-destructive/10 text-destructive",
        tone === "success" &&
          "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        tone === "info" && "border-border bg-muted/50 text-foreground",
      )}
    >
      {children}
    </div>
  );
}

export function SubmitLabel({
  busy,
  children,
  busyText,
}: {
  busy: boolean;
  children: ReactNode;
  busyText: string;
}) {
  return busy ? (
    <>
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {busyText}
    </>
  ) : (
    <>{children}</>
  );
}

/** Tela de espera enquanto a sessão é verificada. */
export function SessionLoading({
  label = "Verificando sua sessão…",
}: {
  label?: string | undefined;
}) {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-background"
      role="status"
      aria-live="polite"
    >
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {label}
      </p>
    </div>
  );
}
