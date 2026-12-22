import { expect, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { mostrarBarras } from "./barras";

export const CELULAR = {
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel) Chrome/130 Mobile Safari/537.36",
  viewport: { width: 412, height: 860 },
  hasTouch: true,
};

/**
 * La cámara de mentira. La app cree que está en Android; la «foto» es un lienzo con los renglones
 * que indique la prueba, y sus palabras llegan con la posición en que se dibujaron.
 */
export async function simularCamara(page: Page) {
  await page.addInitScript(() => {
    if (window.top !== window) return; // las páginas del libro son iframes
    const PASO = 22, ALTO = 60, MARGEN = 60;
    const fotografiar = (renglones: string[]) => {
      const ancho = MARGEN * 2 + PASO * Math.max(...renglones.map(r => r.length), 1), alto = MARGEN * 2 + ALTO * renglones.length;
      const lienzo = document.createElement("canvas");
      Object.assign(lienzo, { width: ancho, height: alto });
      const c = lienzo.getContext("2d")!;
      c.fillStyle = "#efe8da";
      c.fillRect(0, 0, ancho, alto);
      c.fillStyle = "#222";
      c.font = "36px monospace";
      const leidos = renglones.map((renglon, i) => [...renglon.matchAll(/\S+/g)].map(({ 0: texto, index }) => {
        const palabra = { texto, x: MARGEN + index * PASO, y: MARGEN + i * ALTO, ancho: texto.length * PASO, alto: 40 };
        c.fillText(texto, palabra.x, palabra.y + 32, palabra.ancho);
        return palabra;
      }));
      return { ancho, alto, renglones: leidos, jpg: lienzo.toDataURL("image/jpeg").split(",")[1] };
    };
    let n = 0;
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        transformCallback: () => ++n,
        unregisterCallback: () => {},
        invoke: async (orden: string) => {
          if (orden === "plugin:app|version") return "0.8.0";
          if (!orden.startsWith("plugin:foto|")) return;
          const siguiente = localStorage.getItem("camara");
          // La cámara queda abierta y no contesta: así se ve desde fuera que Android cerró la app.
          if (orden.endsWith("tomar") && siguiente === "abierta") return new Promise(() => {});
          if (siguiente === "sin-camara") throw { code: "SIN_CAMARA", message: "No hay cámara" };
          if (siguiente === "averiada") throw { message: "Se averió" };
          return siguiente ? fotografiar(JSON.parse(siguiente)) : {};
        },
      },
    });
  });
}

/** Lo que verá la cámara: los renglones de la página, o nada si la persona se arrepiente. */
export const enLaCamara = (page: Page, que: string[] | "" | "abierta" | "sin-camara" | "averiada") =>
  page.evaluate(que => localStorage.setItem("camara", que), typeof que === "string" ? que : JSON.stringify(que));

export async function abrirFaro(page: Page) {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(fileURLToPath(new URL("./fixtures/faro.epub", import.meta.url)));
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
}

export async function fotografiar(page: Page, renglones: string[]) {
  await enLaCamara(page, renglones);
  await mostrarBarras(page);
  await page.locator("#btn-buscar").click();
  await page.locator("#btn-foto").click();
  await expect(page.locator("#palabras-foto rect")).toHaveCount(renglones.join(" ").split(/\s+/).length);
}

/** El centro de una palabra de la foto (por su orden) o de un tirador, en la pantalla. */
export async function centro(page: Page, selector: string, n = 0) {
  const caja = (await page.locator(selector).nth(n).boundingBox())!;
  return { x: caja.x + caja.width / 2, y: caja.y + caja.height / 2 };
}

export async function arrastrar(page: Page, de: { x: number; y: number }, a: { x: number; y: number }) {
  await page.mouse.move(de.x, de.y);
  await page.mouse.down();
  await page.mouse.move((de.x + a.x) / 2, (de.y + a.y) / 2, { steps: 4 });
  await page.mouse.move(a.x, a.y, { steps: 4 });
  await page.mouse.up();
}

/** Pasa el dedo de una palabra a otra de la foto. */
export async function senalar(page: Page, desde: number, hasta: number) {
  await arrastrar(page, await centro(page, "#palabras-foto rect", desde), await centro(page, "#palabras-foto rect", hasta));
}
