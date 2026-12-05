// Sobe o build de produção (preset node-server) localmente na porta 8091 com o Supabase de teste.
// Gere antes: NITRO_PRESET=node-server npx vite build. Nenhum valor é impresso.
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
const env = { ...process.env, ...read(".env.prospecotr.local"), ...read(".env.servidor.local"), PORT: "8091", HOST: "127.0.0.1" };
spawn(process.execPath, [path.join(root, ".output/server/index.mjs")], { cwd: root, env, stdio: "inherit" });
