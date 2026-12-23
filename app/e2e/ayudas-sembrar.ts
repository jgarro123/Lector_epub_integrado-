// Notas de hace tiempo, puestas directamente en la base de datos: escribirlas de una en una sería lento
// y todas serían de hoy.
import { expect, type Page } from "@playwright/test";
import type { Nota } from "../src/core/notas";
import { abrir, guardadoQuieto, irACapitulo } from "./ayudas-cajon";
import { mostrarBarras } from "./barras";

export const HOY = new Date("2026-12-22T17:00:00Z");

type Vista = HTMLElement & {
  getCFI(indice: number, rango?: Range): string;
  renderer: { getContents(): { doc: Document }[] };
};
export type Sembrada = Partial<Nota> & { id: string; dias: number; capituloN?: number };

/** Abre el libro de prueba, le pone notas de hace tiempo y vuelve a la biblioteca. */
export async function sembrar(page: Page, notas: Sembrada[]) {
  await page.clock.setFixedTime(HOY);
  await abrir(page);
  const anclas: Nota["ancla"][] = [];
  for (const n of [3, 2, 1]) {
    await irACapitulo(page, n);
    anclas[n] = await page.locator("foliate-view").evaluate((el, i) => {
      const vista = el as Vista;
      const p = vista.renderer.getContents()[0].doc.querySelector("p")!;
      const rango = p.ownerDocument.createRange();
      rango.setStart(p.firstChild!, 0);
      rango.setEnd(p.firstChild!, 30);
      return { cfi: vista.getCFI(i, rango), fraccion: i / 3, cita: String(rango), prefijo: "", sufijo: "" };
    }, n - 1);
  }
  const { progreso } = await guardadoQuieto(page);
  const filas = notas.map(({ dias, capituloN = 3, ...n }) => {
    const creadoEn = new Date(HOY.getTime() - dias * 86_400_000).toISOString();
    return { libroId: progreso.libroId, tipo: "subrayado", ancla: anclas[capituloN], color: "#f2ca52", estilo: "fondo",
      contenido: "", etiquetas: [], autor: "yo", borrado: false, dispositivoId: "pc", creadoEn, modificadoEn: creadoEn, ...n };
  });
  await page.evaluate(filas => new Promise<void>((resolve, reject) => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction("notas", "readwrite");
      for (const n of filas) tx.objectStore("notas").put(n);
      tx.oncomplete = () => { bd.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), filas);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator(".libro-abrir")).toBeVisible();
}
