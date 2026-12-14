// Herramienta del puente Claude ⇄ Codex (docs/puente/README.md).
//   node scripts/puente.mjs estado            → lista las tareas con su estado
//   node scripts/puente.mjs nueva "Título"    → crea la siguiente tarea desde la plantilla
//   node scripts/puente.mjs aviso             → (para el hook de Claude) resumen en JSON
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const carpeta = (n) => path.join(raiz, "docs", "puente", n);

export function leerTareas() {
  const dir = carpeta("tareas");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}-.+\.md$/.test(f))
    .sort()
    .map((archivo) => {
      const texto = fs.readFileSync(path.join(dir, archivo), "utf8");
      const numero = archivo.slice(0, 3);
      return {
        numero,
        archivo,
        titulo: (texto.match(/^#\s*\d{3}\s*·\s*(.+)$/m)?.[1] ?? archivo).trim(),
        estado: (texto.match(/^Estado:\s*(.+)$/m)?.[1] ?? "?").trim(),
        informe: fs.existsSync(path.join(carpeta("informes"), `${numero}.md`)),
      };
    });
}

function nueva(titulo) {
  const tareas = leerTareas();
  const siguiente = String((Number(tareas.at(-1)?.numero ?? 0) || 0) + 1).padStart(3, "0");
  const nombre = titulo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const plantilla = fs.readFileSync(path.join(raiz, "docs", "puente", "plantilla-tarea.md"), "utf8");
  const archivo = path.join(carpeta("tareas"), `${siguiente}-${nombre}.md`);
  fs.writeFileSync(
    archivo,
    plantilla.replace("# NNN · Título", `# ${siguiente} · ${titulo}`).replace("codex/NNN-nombre", `codex/${siguiente}-${nombre}`),
  );
  console.log(`Creada: ${path.relative(raiz, archivo)}`);
}

const [orden, ...resto] = process.argv.slice(2);
if (orden === "nueva" && resto.length) nueva(resto.join(" "));
else if (orden === "aviso") {
  // Lo usa el hook SessionStart de Claude: solo avisa si hay algo que mirar.
  const tareas = leerTareas();
  const porRevisar = tareas.filter((t) => /hecha|bloqueada/i.test(t.estado));
  const pendientes = tareas.filter((t) => /pendiente|en curso/i.test(t.estado));
  if (porRevisar.length || pendientes.length) {
    const lineas = [
      "Puente con Codex (docs/puente/):",
      ...porRevisar.map((t) => `- POR REVISAR ${t.numero} «${t.titulo}» (${t.estado}); informe: docs/puente/informes/${t.numero}.md`),
      ...pendientes.map((t) => `- ${t.estado} ${t.numero} «${t.titulo}»`),
    ];
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: lineas.join("\n") } }));
  }
} else {
  const tareas = leerTareas();
  if (!tareas.length) console.log("No hay tareas en docs/puente/tareas/.");
  for (const t of tareas) console.log(`${t.numero}  ${t.estado.padEnd(10)}  ${t.titulo}${t.informe ? "  (con informe)" : ""}`);
}
