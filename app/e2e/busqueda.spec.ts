import { expect, test, type Page } from "@playwright/test";
import { abrir, guardado } from "./ayudas-cajon";
import { mostrarBarras } from "./barras";

async function lupa(page: Page) {
  await mostrarBarras(page);
  await page.locator("#btn-buscar").click();
  await expect(page.locator("#texto-busqueda")).toBeFocused();
}

function resaltados(page: Page) {
  return page.locator("foliate-view").evaluate(el => {
    const vista = el as HTMLElement & {
      renderer: { getContents(): { overlayer: { element: SVGElement } }[] };
    };
    const svg = vista.renderer.getContents()[0].overlayer.element;
    return { actual: svg.querySelectorAll(".coincidencia-actual").length, total: svg.childElementCount };
  });
}

test("la lupa busca sin tildes, admite fragmentos y solo recuerda la consulta mientras el libro está abierto", async ({ page }) => {
  await abrir(page);
  // Añadimos dos variantes al documento que lee el buscador real, sin modificar el EPUB compartido.
  await page.locator("foliate-view").evaluate(el => {
    const vista = el as HTMLElement & { book: { sections: { createDocument(): Promise<Document> }[] } };
    const seccion = vista.book.sections[0];
    const crear = seccion.createDocument.bind(seccion);
    seccion.createDocument = async () => {
      const doc = await crear();
      doc.querySelector("p")!.firstChild!.nodeValue = "Árbol ÁRBOL";
      return doc;
    };
  });
  await page.keyboard.press("Control+f");
  const campo = page.locator("#texto-busqueda");
  const resumen = page.locator("#resumen-busqueda");
  await expect(campo).toBeFocused();
  await campo.fill("a");
  await expect(resumen).toContainText("dos letras");
  await campo.fill("arbol");
  await expect(resumen).toHaveText("2 coincidencias en 1 capítulo");
  await expect(page.locator(".resultado-busqueda mark")).toHaveText(["Árbol", "ÁRBOL"]);
  await campo.fill("inexistente");
  await campo.press("Enter");
  await expect(resumen).toHaveText("Sin resultados");
  await campo.fill("RBO");
  await campo.press("Enter");
  await expect(page.locator(".resultado-busqueda mark")).toHaveText(["rbo", "RBO"]);
  await page.locator("#btn-cerrar-busqueda").click();
  await expect.poll(() => resaltados(page)).toEqual({ actual: 0, total: 0 });
  await lupa(page);
  await expect(campo).toHaveValue("RBO");
  await expect(resumen).toHaveText("2 coincidencias en 1 capítulo");
  await campo.press("Escape");
  await expect(page.locator("#hoja-busqueda")).toBeHidden();
  await page.locator("#btn-biblioteca").click();
  await page.locator(".libro-abrir").first().click();
  await expect(page.locator("#btn-buscar")).toBeEnabled();
  await lupa(page);
  await expect(campo).toHaveValue("");
  await expect(page.locator(".resultado-busqueda")).toHaveCount(0);
});

test("oculta también los pasajes posteriores de un mismo capítulo y descarta una consulta sustituida", async ({ page }) => {
  await abrir(page);
  await lupa(page);
  const campo = page.locator("#texto-busqueda");
  await campo.fill("PARRAFO");
  await campo.press("Enter");
  await expect(page.locator("#resumen-busqueda")).toHaveText(/^\d+ coincidencias en 3 capítulos$/);
  const filas = page.locator(".grupo-busqueda").first().locator(".resultado-busqueda");
  await expect(filas.first().locator("mark")).toHaveText("Párrafo");
  await expect(filas.last()).toHaveAttribute("data-adelante", "");
  await expect(filas.last().locator("mark")).toHaveCount(0);
  await campo.fill("parrafo 1 del capitulo");
  await campo.press("Enter");
  await campo.fill("sincoincidencias");
  await expect(page.locator("#resumen-busqueda")).toHaveText("Sin resultados");
  await expect(page.locator(".grupo-busqueda")).toHaveCount(0);
  await expect.poll(() => resaltados(page)).toEqual({ actual: 0, total: 0 });
});

for (const [nombre, width, height] of [["celular horizontal", 740, 360], ["tablet", 1024, 768]] as const) {
  test.describe(nombre, () => {
    test.use({ viewport: { width, height }, hasTouch: true });
    test("revela, salta y recorre una frase en orden sin cambiar el progreso ni los días", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-01-10T17:00:00Z"));
      await abrir(page);
      await lupa(page);
      const campo = page.locator("#texto-busqueda");
      await campo.fill("PARRAFO 1 del capitulo");
      await campo.press("Enter");
      await expect(page.locator("#resumen-busqueda")).toHaveText("3 coincidencias en 3 capítulos");
      const grupos = page.locator("#resultados-busqueda > li.grupo-busqueda[data-capitulo]");
      await expect(grupos.locator("h3")).toHaveText(["Capítulo 1", "Capítulo 2", "Capítulo 3"]);
      const filas = grupos.locator("ol > li.resultado-busqueda[data-cfi] > button");
      await expect(filas.first().locator("mark")).toHaveText("Párrafo 1 del capítulo");
      await expect(filas.nth(1)).toHaveText("Más adelante · Tocar para revelar");
      await expect(filas.nth(1)).toBeInViewport();
      const antes = await guardado(page);
      expect(antes.progreso.capitulo).toBe("Capítulo 1");
      expect(antes.dias).toHaveLength(1);
      await page.clock.setFixedTime(new Date("2026-01-11T17:00:00Z"));
      await filas.nth(1).tap();
      await expect(filas.nth(1).locator("mark")).toHaveText("Párrafo 1 del capítulo");
      await expect(page.locator("#progreso")).toContainText("Capítulo 1");
      await filas.nth(1).tap();
      await expect(page.locator("#hoja-busqueda")).toBeHidden();
      const posicion = page.locator("#posicion-busqueda");
      await expect(posicion).toHaveText("2 de 3");
      await expect(page.locator("#progreso")).toContainText("Capítulo 2");
      await expect.poll(async () => (await resaltados(page)).actual).toBe(1);
      const siguiente = page.locator("#btn-resultado-siguiente");
      await siguiente.tap();
      await expect(posicion).toHaveText("3 de 3");
      await expect(page.locator("#progreso")).toContainText("Capítulo 3");
      await expect(siguiente).toBeDisabled();
      await page.locator("#btn-resultado-anterior").tap();
      await expect(posicion).toHaveText("2 de 3");
      await expect(page.locator("#progreso")).toContainText("Capítulo 2");
      expect(await guardado(page)).toEqual(antes);
      await page.locator("#btn-lista-busqueda").tap();
      await expect(page.locator("#navegar-busqueda")).toBeHidden();
      await expect(filas.nth(1)).toBeFocused();
      await filas.nth(1).tap();
      await page.locator("#btn-salir-busqueda").tap();
      await expect(page.locator("#navegar-busqueda")).toBeHidden();
      await expect.poll(() => resaltados(page)).toEqual({ actual: 0, total: 0 });
      await page.locator("#btn-volver-salto").tap();
      await expect(page.locator("#progreso")).toContainText("Capítulo 1");
      await expect(page.locator("#btn-volver-salto")).toBeHidden();
      expect(await guardado(page)).toEqual(antes);
    });
  });
}
