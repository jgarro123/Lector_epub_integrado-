// Hook de Claude Code (PreToolUse, Bash y PowerShell).
// Regla del proyecto: no se compila la app sin que pasen las pruebas.
// Si el comando que Claude va a ejecutar compila la app con Tauri, primero corre
// "npm run verificar" (tipos + pruebas unitarias + pruebas de extremo a extremo).
// Si algo falla, sale con código 2: Claude Code bloquea el comando y le muestra el motivo.
// (scripts/publicar.ps1 ya verifica por su cuenta, así que aquí no se repite.)
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

let entrada = "";
process.stdin.setEncoding("utf8");
for await (const trozo of process.stdin) entrada += trozo;

let comando = "";
try {
  comando = JSON.parse(entrada)?.tool_input?.command ?? "";
} catch {
  process.exit(0); // entrada inesperada: no bloqueamos nada
}

const compila = /tauri(\.cmd)?["']?\s+(android\s+|ios\s+)?build\b/i.test(comando);
if (!compila) process.exit(0);

const raiz = process.env.CLAUDE_PROJECT_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const app = path.join(raiz, "app");

const r = spawnSync("npm run verificar", { cwd: app, shell: true, encoding: "utf8" });
if (r.status === 0) process.exit(0);

const salida = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.trim().split("\n").slice(-40).join("\n");
process.stderr.write(
  `Compilación bloqueada: "npm run verificar" falló. Arregla las pruebas antes de compilar.\n\n${salida}\n`,
);
process.exit(2);
