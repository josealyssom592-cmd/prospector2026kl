// Sobe o app local apontando SÓ para o Supabase de teste "prospecotr".
// - .env.prospecotr.local: URL + chave publicável (podem ir ao navegador).
// - .env.servidor.local: segredos SÓ do servidor (TOMTOM_API_KEY, SUPABASE_SERVICE_ROLE_KEY,
//   SEARCH_CURSOR_SECRET). Não é lido pelo Vite (nome fora do padrão de modo) e nunca vai ao bundle.
// Segredo ausente vira "disabled": o .env antigo (chaves comprometidas) nunca é usado.
// Nenhum valor é impresso.
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => {
  const out = {};
  const file = path.join(root, name);
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && !m[2].startsWith("#")) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
};

const env = { ...process.env, ...read(".env.prospecotr.local") };
const secrets = read(".env.servidor.local");
const SERVER_ONLY = ["TOMTOM_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SEARCH_CURSOR_SECRET", "GEMINI_API_KEY", "LOVABLE_CRON_SECRET"];
for (const key of SERVER_ONLY) env[key] = secrets[key] || "disabled";
env.VITE_TOMTOM_MAP_KEY = "";
// Com chave TomTom real, a busca de demonstração fica desligada: nunca misturar fictício e real.
const realSearch = env.TOMTOM_API_KEY !== "disabled";
if (realSearch) env.VITE_SEARCH_DEMO = "false";

const status = (key) => (env[key] === "disabled" ? "ausente" : "configurada");
console.log(
  `[prospecotr] TOMTOM_API_KEY: ${status("TOMTOM_API_KEY")} · SUPABASE_SERVICE_ROLE_KEY: ${status("SUPABASE_SERVICE_ROLE_KEY")} · SEARCH_CURSOR_SECRET: ${status("SEARCH_CURSOR_SECRET")} · busca: ${realSearch ? "TomTom real" : env.VITE_SEARCH_DEMO === "true" ? "demonstração" : "desligada"}`,
);

const vite = path.join(root, "node_modules", "vite", "bin", "vite.js");
const child = spawn(process.execPath, [vite, "dev", "--mode", "prospecotr"], { cwd: root, env, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
