import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  useRouterState,
  useNavigate,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/prospector/AppShell";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { usePreferenceSync } from "@/features/prospector/preferences";
import { supabase } from "@/integrations/supabase/client";
import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { isPublicPath, safeRedirect } from "@/features/auth/auth-core";
import { SessionLoading } from "@/components/auth/AuthLayout";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    title: "PROSPECTOR | Apex SLS",
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { name: "author", content: "Apex SLS" },
      { name: "description", content: "PROSPECTOR, a plataforma de prospecção da Apex SLS." },
      { property: "og:title", content: "PROSPECTOR | Apex SLS" },
      { property: "og:description", content: "Plataforma de prospecção da Apex SLS." },
      { name: "theme-color", content: "#0b6fa4" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "PROSPECTOR | Apex SLS" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "apple-touch-icon", href: "/icon-512.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const legacy = useRouterState({ select: (state) => state.location.pathname === "/rapido" });
  usePreferenceSync(!legacy);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      // Ao sair, nada em cache de uma conta pode aparecer para a próxima.
      if (event === "SIGNED_OUT") queryClient.clear();
      else void queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <AuthProvider>
          <AppFrame />
        </AuthProvider>
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

/**
 * Área autenticada: toda rota que não é pública exige sessão Supabase.
 * Sem sessão, a pessoa vai para /entrar levando o destino solicitado.
 * O AppShell (e os dados locais) é montado por conta (key = id do usuário).
 */
function AppFrame() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  // Decide pelo que o <Outlet /> vai renderizar (a última rota casada), não pela URL:
  // durante uma navegação a URL muda antes das rotas, e uma tela privada poderia
  // aparecer por um instante fora do AppShell.
  const renderedPath = useRouterState({
    select: (state) => state.matches[state.matches.length - 1]?.pathname ?? state.location.pathname,
  });
  const href = useRouterState({ select: (state) => state.location.href });
  const isPublic = isPublicPath(renderedPath);
  // Já a caminho de uma tela pública (ex.: /entrar): não redirecionar de novo.
  const headingToPublic = isPublicPath(href);

  useEffect(() => {
    if (status !== "signed-out" || isPublic || headingToPublic) return;
    const target = safeRedirect(href, "");
    void navigate({
      to: "/entrar",
      search: target && target !== "/" ? { redirect: target } : {},
      replace: true,
    });
  }, [status, isPublic, headingToPublic, href, navigate]);

  if (isPublic) return <Outlet />;
  if (status !== "signed-in" || !user) return <SessionLoading />;
  return (
    <AppShell key={user.id}>
      <Outlet />
    </AppShell>
  );
}
