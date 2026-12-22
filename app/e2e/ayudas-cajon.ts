import { expect, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { mostrarBarras } from "./barras";
import type { Progreso, DiaDeLectura } from "../src/core/modelo";

const libro = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));
export type Vista = HTMLElement & {
  goTo(index: number): Promise<unknown>;
  lastLocation: { range: Range; cfi: string };
};

export async function abrir(page: Page) {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(libro);
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
}

export async function irACapitulo(page: Page, numero: number) {
  await page.locator("foliate-view").evaluate(async (el, numero) => {
    await (el as Vista).goTo(numero - 1);
  }, numero);
  await expect(page.locator("#progreso")).toContainText("Capítulo " + numero);
}

export async function seleccionar(page: Page) {
  await page.locator("foliate-view").evaluate(async el => {
    const doc = (el as Vista).lastLocation.range.startContainer.ownerDocument!;
    await doc.fonts.ready;
    const texto = doc.querySelector("p")!.firstChild!;
    const rango = doc.createRange();
    rango.setStart(texto, 0);
    rango.setEnd(texto, 42);
    const sel = doc.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(rango);
  });
  await expect(page.locator("#barra-seleccion")).toBeVisible();
}

export async function cajon(page: Page) {
  const hoja = page.locator("#hoja-cajon-libro");
  // Al cerrar una nota abierta desde el cajón ya se ha vuelto a él.
  if (await hoja.isVisible()) return;
  // Mientras se guarda un subrayado el texto sigue seleccionado, y tocar la página no hace nada.
  await expect(page.locator("#barra-seleccion")).toBeHidden();
  await mostrarBarras(page);
  await page.locator("#btn-notas").click();
  await expect(hoja).toBeVisible();
}

/** Tocar la página cierra cualquier hoja y, con otro toque, las barras. */
export async function paginaLimpia(page: Page) {
  const { width, height } = page.viewportSize()!;
  const tocar = () => page.mouse.click(width * 0.42, height * 0.32);
  if (await page.locator(".hoja:visible").count()) {
    await tocar();
    await expect(page.locator(".hoja:visible")).toHaveCount(0);
  }
  if (await page.locator("#barra").isVisible()) {
    await tocar();
    await expect(page.locator("#barra")).toBeHidden();
  }
}

/** Al abrir un libro el avance se escribe más de una vez, mientras se cargan las fuentes. */
export async function guardadoQuieto(page: Page) {
  let anterior = "";
  await expect.poll(async () => {
    const texto = JSON.stringify(await guardado(page));
    const igual = texto === anterior;
    anterior = texto;
    return igual;
  }, { intervals: [300] }).toBe(true);
  return guardado(page);
}

// Verificamos los registros completos. Incluso una nueva fecha con el mismo porcentaje sería un avance falso.
export async function guardado(page: Page) {
  return page.evaluate(() => new Promise<{ progreso: Progreso; dias: DiaDeLectura[] }>((resolve, reject) => {
    const db = indexedDB.open("mi-lector");
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const tx = db.result.transaction(["progreso", "lecturas"]);
      const p = tx.objectStore("progreso").getAll();
      const d = tx.objectStore("lecturas").getAll();
      tx.oncomplete = () => resolve({ progreso: p.result[0], dias: d.result });
      tx.onabort = () => reject(tx.error);
      db.result.close();
    };
  }));
}
