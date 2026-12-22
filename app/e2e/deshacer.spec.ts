// Ninguna nota se pierde con un toque: la esquina respeta lo escrito y todo borrado se puede deshacer.
import { expect, test, type Page } from "@playwright/test";
import { abrir, cajon, guardado, irACapitulo, seleccionar, type Vista } from "./ayudas-cajon";
import { mostrarBarras } from "./barras";
import type { Nota } from "../src/core/notas";

const esquina = (page: Page) => page.locator("#esquina-pagina");
const aviso = (page: Page) => page.locator("#aviso-deshacer");
const deshacer = (page: Page) => page.locator("#btn-deshacer");
const editor = (page: Page) => page.locator("#editor-nota");

async function notas(page: Page) {
  return page.evaluate(() => new Promise<Nota[]>((resolve, reject) => {
    const db = indexedDB.open("mi-lector");
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const q = db.result.transaction("notas").objectStore("notas").getAll();
      db.result.close();
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    };
  }));
}

// Los trazos que foliate dibuja sobre el texto: sin marcas no queda ninguno.
const trazos = (page: Page) => page.locator("foliate-view").evaluate(el =>
  (el as Vista & { renderer: { getContents(): { overlayer: { element: SVGElement } }[] } })
    .renderer.getContents().reduce((n, c) => n + c.overlayer.element.childElementCount, 0));

async function marcarCon(page: Page, texto: string) {
  await esquina(page).click();
  await page.locator("#btn-anotar-marcador").click();
  await editor(page).fill(texto);
}

async function cruzan(page: Page, a: string, b: string) {
  const [x, y] = await Promise.all([page.locator(a).boundingBox(), page.locator(b).boundingBox()]);
  if (!x || !y) throw new Error("Falta uno de los dos en pantalla: " + a + ", " + b);
  return x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height;
}

test("la esquina no borra un marcador con texto, ni siquiera recién escrito", async ({ page }) => {
  await abrir(page);
  await marcarCon(page, "Volver aquí para el examen");
  // Sin esperar el guardado automático: el toque guarda, cierra la nota y no borra.
  await esquina(page).click();
  await expect(page.locator("#globo-nota")).toBeHidden();
  await expect(esquina(page)).toHaveAttribute("data-doblada");
  await expect(esquina(page)).toHaveAccessibleName("Ver la nota del marcador");
  await esquina(page).click();
  await expect(page.locator("#globo-contenido")).toHaveText("Volver aquí para el examen");
  await expect(aviso(page)).toBeHidden();
  expect(await notas(page)).toMatchObject([{ contenido: "Volver aquí para el examen", borrado: false }]);
  await page.locator("#btn-borrar-nota").click();
  await expect(esquina(page)).not.toHaveAttribute("data-doblada");
  await deshacer(page).click();
  await expect(esquina(page)).toHaveAttribute("data-doblada");
  expect(await notas(page)).toMatchObject([{ contenido: "Volver aquí para el examen", borrado: false }]);
});

test("un marcador solo con espacios cuenta como vacío y vuelve al deshacer o al tocar la esquina", async ({ page }) => {
  await abrir(page);
  await marcarCon(page, "   ");
  await page.locator("#btn-cerrar-globo").click();
  const [original] = await notas(page);
  for (const recuperar of [deshacer(page), esquina(page)]) {
    await esquina(page).click();
    await expect(page.locator("#texto-deshacer")).toHaveText("Marcador quitado");
    await expect(esquina(page)).not.toHaveAttribute("data-doblada");
    await recuperar.click();
    await expect(aviso(page)).toBeHidden();
    await expect(esquina(page)).toHaveAttribute("data-doblada");
    const todas = await notas(page);
    expect(todas).toHaveLength(1);
    expect(todas[0]).toMatchObject({ id: original.id, creadoEn: original.creadoEn, borrado: false });
  }
});

test("deshacer devuelve el subrayado con las últimas letras, su color y su ficha, sin mover la lectura", async ({ page }) => {
  await abrir(page);
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await editor(page).fill("Una idea");
  await expect(page.locator("#globo-nota")).toHaveAttribute("data-estado", "guardada");
  await editor(page).fill("Una idea completa");
  await page.locator("#btn-borrar-nota").click();
  await expect(page.locator("#texto-deshacer")).toHaveText("Nota borrada");
  expect(await trazos(page)).toBe(0);
  await expect(page.locator(".regla-marca")).toHaveCount(0);
  const [borrada] = await notas(page);
  const antes = await guardado(page);
  await deshacer(page).click();
  await expect.poll(() => trazos(page)).toBeGreaterThan(0);
  await expect(page.locator(".regla-marca")).toHaveCount(1);
  await expect(page.locator("#globo-nota")).toBeHidden();
  expect(await guardado(page)).toEqual(antes);
  const [vuelta] = await notas(page);
  expect(vuelta).toEqual({
    ...borrada, contenido: "Una idea completa", borrado: false, version: borrada.version + 1, actualizadoEn: vuelta.actualizadoEn,
  });
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await expect.poll(() => trazos(page)).toBeGreaterThan(0);
  await cajon(page);
  await expect(page.locator(".marca-cajon .ficha-extracto")).toHaveText("Una idea completa");
});

test("vaciar el texto y borrar enseguida no pierde lo que había escrito", async ({ page }) => {
  await abrir(page);
  await marcarCon(page, "Lo que había");
  await expect(page.locator("#globo-nota")).toHaveAttribute("data-estado", "guardada");
  // En un solo paso, para que no alcance a correr el guardado automático.
  await page.evaluate(() => {
    const caja = document.querySelector<HTMLTextAreaElement>("#editor-nota")!;
    caja.value = "";
    caja.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("btn-borrar-nota")!.click();
  });
  await deshacer(page).click();
  await expect(esquina(page)).toHaveAccessibleName("Ver la nota del marcador");
  expect(await notas(page)).toMatchObject([{ contenido: "Lo que había", borrado: false }]);
});

test("la nota de capítulo vuelve, también a su hoja si se reabrió vacía", async ({ page }) => {
  await abrir(page);
  await cajon(page);
  await page.locator("#btn-cajon-capitulo").click();
  await page.locator("#editor-capitulo").fill("Sobre el capítulo");
  await page.locator("#btn-borrar-capitulo").click();
  await expect(page.locator("#texto-deshacer")).toHaveText("Nota borrada");
  await cajon(page);
  await page.locator("#btn-cajon-capitulo").click();
  await expect(page.locator("#editor-capitulo")).toHaveValue("");
  await deshacer(page).click();
  await expect(page.locator("#editor-capitulo")).toHaveValue("Sobre el capítulo");
  await page.locator("#editor-capitulo").fill("Sobre el capítulo uno");
  await page.locator("#btn-cerrar-capitulo").click();
  await expect(page.locator("#hoja-capitulo")).toBeHidden();
  expect(await notas(page)).toMatchObject([{ contenido: "Sobre el capítulo uno", borrado: false }]);
});

test("la entrada del cuaderno vuelve a su sitio; una que nunca tuvo texto se descarta sin aviso", async ({ page }) => {
  await abrir(page);
  await cajon(page);
  await page.locator("#btn-cajon-cuaderno").click();
  const caja = page.locator("#lista-cuaderno textarea");
  const filas = page.locator("#lista-cuaderno > li");
  await caja.fill("Primera");
  await page.locator("#btn-nueva-entrada").click();
  await expect(filas).toHaveCount(2);
  await caja.fill("Segunda");
  await page.locator("#btn-nueva-entrada").click();
  await expect(filas).toHaveCount(3);
  await page.getByRole("button", { name: "Cerrar entrada" }).click();
  await expect(filas).toHaveCount(2);
  await expect(aviso(page)).toBeHidden();
  await filas.last().locator(".texto-entrada").click();
  await caja.fill("");
  await page.getByRole("button", { name: "Cerrar entrada" }).click();
  await expect(page.locator("#texto-deshacer")).toHaveText("Entrada borrada");
  await expect(filas).toHaveCount(1);
  await deshacer(page).click();
  await expect(filas.locator(".texto-entrada")).toHaveText(["Segunda", "Primera"]);
});

test("un borrado nuevo reemplaza el aviso, pasar página lo conserva y salir del libro lo quita", async ({ page }) => {
  await abrir(page);
  await esquina(page).click();
  await esquina(page).click();
  await expect(page.locator("#texto-deshacer")).toHaveText("Marcador quitado");
  await seleccionar(page);
  await page.locator("#colores-seleccion button").first().click();
  await expect(page.locator("#barra-seleccion")).toBeHidden();
  await cajon(page);
  await page.locator("#lista-cajon .ficha-cajon").click();
  await page.locator("#btn-borrar-nota").click();
  await expect(page.locator("#texto-deshacer")).toHaveText("Subrayado borrado");
  await irACapitulo(page, 2);
  await deshacer(page).click();
  await expect(aviso(page)).toBeHidden();
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  const vivas = (await notas(page)).filter(n => !n.borrado);
  expect(vivas).toMatchObject([{ tipo: "subrayado" }]);
  await irACapitulo(page, 1);
  await expect.poll(() => trazos(page)).toBeGreaterThan(0);
  await cajon(page);
  await page.locator("#lista-cajon .ficha-cajon").click();
  await page.locator("#btn-borrar-nota").click();
  await expect(aviso(page)).toBeVisible();
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("#biblioteca")).toBeVisible();
  await expect(aviso(page)).toBeHidden();
});

test("el aviso dura ocho segundos y espera mientras el botón tiene el foco", async ({ page }) => {
  await page.clock.install();
  await abrir(page);
  await esquina(page).click();
  await esquina(page).click();
  await expect(aviso(page)).toBeVisible();
  await page.clock.fastForward(7000);
  await expect(aviso(page)).toBeVisible();
  await deshacer(page).focus();
  await page.clock.fastForward(20_000);
  await expect(aviso(page)).toBeVisible();
  await deshacer(page).blur();
  await page.clock.fastForward(7900);
  await expect(aviso(page)).toBeVisible();
  await page.clock.fastForward(200);
  await expect(aviso(page)).toBeHidden();
});

test("si no se puede guardar, avisa y deja el aviso para volver a intentarlo", async ({ page }) => {
  await abrir(page);
  await esquina(page).click();
  await esquina(page).click();
  await expect(aviso(page)).toBeVisible();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = original; // falla una sola vez
      throw new DOMException("Sin espacio", "QuotaExceededError");
    };
  });
  await deshacer(page).click();
  await expect(page.locator("#error-notas")).toBeVisible();
  // Antes duraba un instante: al ocupar sitio movía la página, y ese movimiento lo borraba.
  await page.waitForTimeout(500);
  await expect(page.locator("#error-notas")).toBeVisible();
  await expect(aviso(page)).toBeVisible();
  await deshacer(page).click();
  await expect(esquina(page)).toHaveAttribute("data-doblada");
  await expect(page.locator("#error-notas")).toBeHidden();
});

for (const [ancho, alto] of [[390, 844], [844, 390], [1133, 744]]) {
  test(`el aviso no tapa «Volver a donde ibas» ni el pie a ${ancho} × ${alto}`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await abrir(page);
    await irACapitulo(page, 2);
    await esquina(page).click();
    await irACapitulo(page, 1);
    await cajon(page);
    await page.locator("#lista-cajon .ficha-cajon").click();
    await expect(page.locator("#btn-volver-salto")).toBeVisible();
    await page.locator("#btn-borrar-nota").click();
    await expect(aviso(page)).toBeVisible();
    for (const barras of [true, false]) {
      if (barras) await mostrarBarras(page);
      else await page.evaluate(() => document.body.classList.remove("barras-visibles"));
      expect(await cruzan(page, "#aviso-deshacer", "#btn-volver-salto")).toBe(false);
      if (barras) expect(await cruzan(page, "#aviso-deshacer", "#pie")).toBe(false);
      const caja = (await aviso(page).boundingBox())!;
      expect(caja.x).toBeGreaterThanOrEqual(0);
      expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
      expect(caja.y).toBeGreaterThanOrEqual(0);
    }
    // Con otra hoja abierta, el aviso sigue a la vista, al alcance y sin tapar los controles de la hoja.
    await cajon(page);
    if (ancho < 900) expect(await cruzan(page, "#aviso-deshacer", "#btn-cerrar-cajon-libro")).toBe(false);
    await expect(deshacer(page)).toBeVisible();
    await deshacer(page).click();
    await expect(page.locator("#lista-cajon .ficha-cajon")).toHaveCount(1);
  });
}
