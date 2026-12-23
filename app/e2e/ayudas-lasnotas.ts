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
  pedidas: { tipo: string; cuadernoId: string; libroId: string; yaVista: boolean; libro: string; nombre: string; cita?: string; portada?: string }[];
  imagenes: number;
  vuelta?: { cuadernoId: string; libroId?: string };
}

/** Las notas de mentira. Vive en localStorage para seguir igual al recargar, como la app de verdad. */
export async function simularLasNotas(page: Page) {
  await page.addInitScript(() => {
    if (window.top !== window) return; // las páginas del libro son iframes
    const leer = () => JSON.parse(localStorage.getItem("simulada") ??
      '{"estado":"lista","ocupada":0,"cuadernos":{},"pedidas":[],"imagenes":0}');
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
        invoke: async (orden: string, datos: { cuadernoId?: string; paginaId?: string; encendida?: boolean }) => {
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
              return { contrato: 1, cuadernos: Object.entries(s.cuadernos).map(([cuadernoId, c]) =>
                ({ cuadernoId, estado: (c as { estado: string }).estado, marca: (c as { marca: string }).marca })) };
            case "paginas": return { paginas: s.cuadernos[datos.cuadernoId!].paginas };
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
  });
}

export const simulada = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("simulada") ?? "null")) as Promise<Simulada>;

/** Cambia algo en Las notas, como haría Juan dentro de ella. */
export async function enLasNotas(page: Page, cambiar: (s: Simulada) => void) {
  const s = await simulada(page) ?? { estado: "lista", ocupada: 0, cuadernos: {}, pedidas: [], imagenes: 0 };
  cambiar(s);
  await page.evaluate(s => localStorage.setItem("simulada", JSON.stringify(s)), s);
}

/** Escribe en la última hoja que pidió MI lector. */
export const escribir = (page: Page, tono = "#336699") => enLasNotas(page, s => {
  const c = s.cuadernos[s.pedidas.at(-1)!.cuadernoId];
  c.marca = tono.slice(1);
  Object.assign(c.paginas[0], { escrita: true, marca: tono.slice(1), tono });
});

/** Volver a MI lector. Con `aLaNota`, con el botón «Volver al libro»; sin él, cambiando de app. */
export async function volver(page: Page, aLaNota = true) {
  if (aLaNota) await enLasNotas(page, s => {
    const { cuadernoId, libroId } = s.pedidas.at(-1)!;
    s.vuelta = { cuadernoId, libroId };
  });
  // Dos vueltas en menos de dos segundos cuentan como una: la pantalla avisa varias veces por cada una.
  await page.waitForTimeout(2100);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}
