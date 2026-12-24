// Une el prototipo en un solo HTML que se abre sin servidor y sin internet:
//   node diseno/prototipos/historia/construir.mjs      (necesita app/node_modules)
// La espina de cada libro es la de la app, sin copiarla: se le aplican al vuelo los cambios de CAMBIOS,
// que son los que haría falta escribir en app/src. Si la app cambia y alguno ya no encaja, se detiene.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url)), app = resolve(aqui, "../../../app");
const leer = ruta => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const CAMBIOS = {
  "espina.ts": [
    // Subir un nivel está siempre en el mismo sitio: del capítulo al libro, y del libro a la historia.
    ["    this.hacerLibre({\n      el,\n", `    this.lienzo.insertAdjacentHTML("beforeend", \`<div class="paso-cap"><button class="mini" data-historia title="Ver este libro en tu historia"><small>Toda la historia</small>\${(this as any).miniHistoria?.() ?? ""}</button></div>\`);\n    this.hacerLibre({\n      el,\n`],
    [`    if (el.closest(".mini")) return this.todo();`, `    if (el.closest("[data-historia]")) return (this as any).aHistoria?.();\n    if (el.closest(".mini")) return this.todo();`],
    ["    this.dialogo.close();\n", "    this.dialogo.close();\n    (this as any).alSalir?.();\n"],
  ],
  // Las fichas no crecen hasta meterse debajo de ese botón.
  "pez.ts": [["Math.min(y0 - (tel ? 26 : 40), H", "Math.min(y0 - (tel ? 58 : 74), H"]],
};

const { rolldown } = await import(pathToFileURL(resolve(app, "node_modules/rolldown/dist/index.mjs")));
const paquete = await rolldown({ input: resolve(aqui, "demo.ts"), plugins: [{
  name: "cambios",
  resolveId: id => id.includes("fontsource") ? "\0letra" : null, // las letras van en los estilos
  load: id => id === "\0letra" ? 'export default ""' : null,
  transform(codigo, id) {
    const lista = CAMBIOS[id.replace(/\\/g, "/").split("/app/src/")[1]];
    if (!lista) return null;
    codigo = codigo.replace(/\r\n/g, "\n");
    for (const [de, a] of lista) {
      if (codigo.split(de).length !== 2) throw new Error("La espina cambió y este ajuste ya no encaja: " + de);
      codigo = codigo.replace(de, () => a);
    }
    return codigo;
  },
}] });
const { output } = await paquete.generate({ format: "iife", minify: true });

const letra = (familia, archivo, resto) => `@font-face{font-family:"${familia}";font-display:swap;${resto};src:url(data:font/woff2;base64,${readFileSync(resolve(app, "node_modules/@fontsource" + archivo)).toString("base64")}) format("woff2")}`;
const estilos = [
  letra("Newsreader Variable", "-variable/newsreader/files/newsreader-latin-wght-normal.woff2", "font-weight:200 800"),
  letra("Newsreader Variable", "-variable/newsreader/files/newsreader-latin-wght-italic.woff2", "font-weight:200 800;font-style:italic"),
  letra("IBM Plex Mono", "/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", "font-weight:400"),
  letra("IBM Plex Mono", "/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2", "font-weight:600"),
  leer(resolve(app, "src/styles.css")).split("/* ---------- LA HISTORIA LECTORA")[0], // los de la app son de la etapa 1
  leer(resolve(aqui, "historia.css")),
].join("\n");
const guion = output[0].code.replace(/<\/script/gi, "<\\/script");
const html = leer(resolve(aqui, "plantilla.html")).replace("/*ESTILOS*/", () => estilos).replace("/*GUION*/", () => guion);
const destino = resolve(aqui, "../i-historia-espina.html");
writeFileSync(destino, html);
console.log(destino, Math.round(html.length / 1024) + " KB");
