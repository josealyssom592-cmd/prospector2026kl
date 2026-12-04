/**
 * Guardas de regressão da Fase 0: autenticação só pelo Supabase, rotas da área
 * autenticada protegidas e servidor local restrito a 127.0.0.1.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isPublicPath } from "./auth-core";

const root = process.cwd();
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts")
      ? [path]
      : [];
  });
}
const files = sourceFiles(join(root, "src"));
const read = (path: string) => readFileSync(path, "utf8");

describe("independência da Lovable na autenticação", () => {
  it("nenhum código usa o login da Lovable", () => {
    const offenders = files.filter((file) =>
      /@lovable\.dev\/cloud-auth-js|integrations\/lovable|lovable\.auth|Continuar com Lovable|brokeredPreviewStorage/.test(
        read(file),
      ),
    );
    expect(offenders).toEqual([]);
  });
  it("o cliente Supabase não usa armazenamento intermediado", () => {
    const client = read(join(root, "src/integrations/supabase/client.ts"));
    expect(client).toContain("persistSession: true");
    expect(client).toContain("autoRefreshToken: true");
    expect(client).not.toContain("previewAuthStorage");
  });
});

describe("área autenticada", () => {
  it("toda rota, exceto as telas de autenticação, exige sessão", () => {
    const routes = readdirSync(join(root, "src/routes")).filter(
      (name) => name.endsWith(".tsx") && name !== "__root.tsx",
    );
    const publicRoutes = routes.filter((name) =>
      isPublicPath(name === "index.tsx" ? "/" : `/${name.replace(/\.tsx$/, "")}`),
    );
    expect(publicRoutes.sort()).toEqual([
      "cadastro.tsx",
      "entrar.tsx",
      "recuperar-senha.tsx",
      "redefinir-senha.tsx",
    ]);
  });
  it("o layout raiz bloqueia rotas protegidas sem sessão", () => {
    const rootRoute = read(join(root, "src/routes/__root.tsx"));
    expect(rootRoute).toContain("<AuthProvider>");
    expect(rootRoute).toMatch(/if \(isPublic\) return <Outlet \/>;/);
    expect(rootRoute).toMatch(/status !== "signed-in" \|\| !user\) return <SessionLoading/);
  });
});

describe("servidor local", () => {
  it("escuta somente em 127.0.0.1", () => {
    const config = read(join(root, "vite.config.ts"));
    expect(config).toMatch(/server:\s*\{\s*host:\s*"127\.0\.0\.1"/);
    expect(config).toMatch(/preview:\s*\{\s*host:\s*"127\.0\.0\.1"/);
  });
});
