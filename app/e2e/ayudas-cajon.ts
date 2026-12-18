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

export async function cajon(page: Page, regla = false) {
  await mostrarBarras(page);
  await page.locator(regla ? "#regla-lectura" : "#btn-notas").click();
  await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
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
