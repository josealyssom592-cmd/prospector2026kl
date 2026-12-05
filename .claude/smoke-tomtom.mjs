// Roda o smoke real da TomTom com a chave do servidor de desenvolvimento, sem imprimir valores.
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env, TOMTOM_REAL_SMOKE: "1" };
const file = path.join(root, ".env.servidor.local");
if (existsSync(file)) for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*(TOMTOM_API_KEY)\s*=\s*(.*?)\s*$/);
  if (m && m[2]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
console.log("TOMTOM_API_KEY:", env.TOMTOM_API_KEY && env.TOMTOM_API_KEY !== "disabled" ? "configurada" : "ausente");
const r = spawnSync(process.execPath, [path.join(root, "node_modules/vitest/vitest.mjs"), "run", "src/lib/tomtom-real.smoke.test.ts", "--silent=false", ...process.argv.slice(2)], { cwd: root, env, stdio: "inherit" });
process.exit(r.status ?? 1);
