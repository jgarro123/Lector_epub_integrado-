import type { Page } from "@playwright/test";

/** Una tablet Android: el lápiz solo aparece aquí. */
export const TABLET = {
  userAgent: "Mozilla/5.0 (Linux; Android 14; Tablet) Chrome/130 Safari/537.36",
  viewport: { width: 800, height: 1280 },
};

interface PaginaSimulada { paginaId: string; marca: string; escrita: boolean; estado: string; tono: string }
export interface Simulada {
  estado: string; // lo que responde al comprobar: lista, no-instalada…
  ocupada: number; // cuántas imágenes responderá «ocupada» antes de entregarlas
  cuadernos: Record<string, { estado: string; marca: string; paginas: PaginaSimulada[] }>;
  funciones: string; // lo que esta versión añade al acuerdo original
  enlaces: Record<string, { paginaId: string; enlaceId: string; izquierda: number; arriba: number; ancho: number; alto: number; estado: string; forma?: string }[]>;
  pedidas: {
    tipo: string; cuadernoId: string; libroId: string; yaVista: boolean; libro: string; nombre: string;
    cita?: string; portada?: string; enlaceId?: string; enlaceTexto?: string; enlaceLetra?: string;
  }[];
  imagenes: number;
  vuelta?: { cuadernoId: string; libroId?: string; enlaceId?: string };
}

const VACIA = '{"estado":"lista","ocupada":0,"funciones":"enlaces","enlaces":{},"cuadernos":{},"pedidas":[],"imagenes":0}';

/** Las notas de mentira. Vive en localStorage para seguir igual al recargar, como la app de verdad. */
export async function simularLasNotas(page: Page) {
  await page.addInitScript(vacia => {
    if (window.top !== window) return; // las páginas del libro son iframes
    const leer = () => JSON.parse(localStorage.getItem("simulada") ?? vacia);
    const dibujar = async (tono: string) => {
      const lienzo = new OffscreenCanvas(160, 220);
      const c = lienzo.getContext("2d")!;
      c.fillStyle = tono;
      c.fillRect(0, 0, 160, 220);
      const bytes = new Uint8Array(await (await lienzo.convertToBlob({ type: "image/webp" })).arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    };
    let n = 0;
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        transformCallback: () => ++n,
        unregisterCallback: () => {},
        invoke: async (orden: string, datos: { cuadernoId?: string; paginaId?: string; encendida?: boolean; enlaceId?: string }) => {
          if (orden === "plugin:app|version") return "0.5.3";
          if (orden === "plugin:pantalla|mantener") return void Object.assign(window, { pantallaEncendida: datos.encendida });
          if (!orden.startsWith("plugin:lasnotas|")) return;
          const s = leer();
          const guardar = () => localStorage.setItem("simulada", JSON.stringify(s));
          switch (orden.split("|")[1]) {
            case "comprobar": return { estado: s.estado };
            case "abrir": {
              s.pedidas.push(datos);
              s.cuadernos[datos.cuadernoId!] ??= { estado: "activa", marca: "0", paginas: [
                { paginaId: "p" + s.pedidas.length, marca: "0", escrita: false, estado: "activa", tono: "" }] };
              // El enlace queda en la hoja aunque todavía no se haya escrito nada. Pedirlo otra vez no lo repite.
              const suyos = s.enlaces[datos.cuadernoId!] ??= [];
              if (datos.enlaceId && !suyos.some((l: { enlaceId: string }) => l.enlaceId === datos.enlaceId)) {
                const c = s.cuadernos[datos.cuadernoId!];
                suyos.push({ paginaId: c.paginas[0].paginaId, enlaceId: datos.enlaceId, izquierda: 0.1, arriba: 0.1 + suyos.length * 0.2, ancho: 0.8, alto: 0.1, estado: "activa", forma: "cita" });
                c.marca = "enlace" + suyos.length;
                Object.assign(c.paginas[0], { escrita: true, marca: c.marca, tono: "#ddddee" });
              }
              guardar();
              return { estado: s.estado };
            }
            case "recoger_vuelta": {
              const vuelta = s.vuelta ?? {};
              delete s.vuelta;
              guardar();
              return vuelta;
            }
            case "cuadernos":
              if (s.estado !== "lista") throw { message: "Las notas no está disponible" };
              return { contrato: 1, funciones: s.funciones, cuadernos: Object.entries(s.cuadernos).map(([cuadernoId, c]) =>
                ({ cuadernoId, estado: (c as { estado: string }).estado, marca: (c as { marca: string }).marca })) };
            case "paginas": return { paginas: s.cuadernos[datos.cuadernoId!].paginas };
            // La columna `forma` solo existe en las versiones que la anuncian.
            case "enlaces": return { enlaces: (s.enlaces[datos.cuadernoId!] ?? []).map((l: { forma?: string }) =>
              s.funciones.split(",").includes("enlace-cuadro") ? l : { ...l, forma: undefined }) };
            case "imagen": {
              s.imagenes++;
              const ocupada = s.ocupada > 0;
              if (ocupada) s.ocupada--;
              guardar();
              if (ocupada) return { ocupada: true };
              const paginas = Object.values(s.cuadernos as Simulada["cuadernos"]).flatMap(c => c.paginas);
              return { webp: await dibujar(paginas.find(p => p.paginaId === datos.paginaId)!.tono) };
            }
          }
        },
      },
    });
  }, VACIA);
}

export const simulada = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("simulada") ?? "null")) as Promise<Simulada>;

/** Cambia algo en Las notas, como haría Juan dentro de ella. */
export async function enLasNotas(page: Page, cambiar: (s: Simulada) => void) {
  const s = await simulada(page) ?? JSON.parse(VACIA) as Simulada;
  cambiar(s);
  await page.evaluate(s => localStorage.setItem("simulada", JSON.stringify(s)), s);
}

/** Escribe en la última hoja que pidió MI lector. */
export const escribir = (page: Page, tono = "#336699") => enLasNotas(page, s => {
  const c = s.cuadernos[s.pedidas.at(-1)!.cuadernoId];
  c.marca = tono.slice(1);
  Object.assign(c.paginas[0], { escrita: true, marca: tono.slice(1), tono });
});

/** Cambia la forma de un enlace: «cita» o «cuadro». La imagen también cambia, y con ella su marca. */
export const darForma = (page: Page, enlaceId: string, forma: string) => enLasNotas(page, s => {
  for (const [cuadernoId, enlaces] of Object.entries(s.enlaces)) for (const l of enlaces) {
    if (l.enlaceId !== enlaceId) continue;
    const c = s.cuadernos[cuadernoId];
    l.forma = forma;
    c.marca = c.paginas.find(p => p.paginaId === l.paginaId)!.marca = forma + c.marca;
  }
});

/** Volver a MI lector. Con `aLaNota`, con el botón «Volver al libro»; sin él, cambiando de app. */
export async function volver(page: Page, aLaNota = true) {
  if (aLaNota) await enLasNotas(page, s => {
    const { cuadernoId, libroId, enlaceId } = s.pedidas.at(-1)!;
    s.vuelta = { cuadernoId, libroId, enlaceId };
  });
  // Dos vueltas en menos de dos segundos cuentan como una: la pantalla avisa varias veces por cada una.
  await page.waitForTimeout(2100);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}
