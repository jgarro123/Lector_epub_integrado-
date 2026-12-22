// La barra debe dejar el mismo espacio para el libro al abrir y cerrar las opciones.
import { mostrarBarras } from "./barras";
import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const libro = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "prueba.epub");

test.beforeEach(async ({ page }) => {
  await page.route("https://api.github.com/**", (r) => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await expect(page.locator("#bienvenida")).toBeVisible();
});

async function abrirLibro(page: Page) {
  await page.locator("#selector").setInputFiles(libro);
  await expect(page.locator("#progreso")).toContainText("%");
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  await mostrarBarras(page);
}

test("teclado: se puede elegir una nota, salir con Escape y abrir los ajustes por separado", async ({ page }) => {
  await abrirLibro(page);
  const notas = page.locator("#btn-notas");
  const cajon = page.locator("#hoja-cajon-libro");
  await notas.press("Enter");
  await expect(page.locator("#btn-cerrar-cajon-libro")).toBeFocused();
  // Tras la ✕ vienen la búsqueda y «Filtrar»; las acciones están al pie de la hoja.
  await page.keyboard.press("Tab");
  await expect(page.locator("#buscar-cajon")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#btn-filtrar-cajon")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(notas).toBeFocused();
  await expect(notas).toHaveAttribute("aria-expanded", "false");
  await expect(cajon).toBeHidden();

  await notas.click();
  await expect(notas).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Ajustes de lectura" }).click();
  await expect(cajon).toBeHidden();
  await expect(page.locator("#panel-pagina")).toBeVisible();
  await notas.click();
  await page.getByRole("button", { name: "+ Nota del capítulo" }).click();
  await expect(page.locator("#panel-pagina")).toBeHidden();
  await expect(page.locator("#editor-capitulo")).toBeFocused();
});

test("cambiar de capítulo a cuaderno desde el cajón guarda el texto y cierra la hoja anterior", async ({ page }) => {
  await abrirLibro(page);
  const notas = page.locator("#btn-notas");
  await notas.click();
  await page.locator("#btn-cajon-capitulo").click();
  await page.locator("#editor-capitulo").fill("Mi primera impresión");
  await notas.click();
  await page.locator("#btn-cajon-cuaderno").click();
  await expect(page.locator("#hoja-cuaderno")).toBeVisible();
  await expect(page.locator("#hoja-capitulo")).toBeHidden();
  await notas.click();
  await page.locator("#btn-cajon-capitulo").click();
  await expect(page.locator("#hoja-cuaderno")).toBeHidden();
  await expect(page.locator("#editor-capitulo")).toBeVisible();
  await expect(page.locator("#editor-capitulo")).toHaveValue("Mi primera impresión");
});

test.describe("barra táctil", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 700 } });

  test("solo la biblioteca ofrece Drive y Añadir libro y el lector reserva una fila para el título", async ({ page }) => {
    const barra = page.locator("#barra");
    const atras = page.getByRole("button", { name: "Volver a la biblioteca" });
    const titulo = page.locator("#titulo-libro");
    const notas = page.locator("#btn-notas");
    const principal = barra.locator("#sello-drive, #btn-abrir, .marca");
    await expect(principal).toHaveCount(3);
    for (const el of await principal.all()) await expect(el).toBeInViewport({ ratio: 1 });
    await expect(notas).toBeHidden();
    await expect(page.locator("#btn-biblioteca")).toBeHidden();

    await abrirLibro(page);
    for (const el of await principal.all()) await expect(el).toBeHidden();
    await expect(titulo).toHaveText("Libro de prueba");
    await expect(atras).toHaveText("");
    await expect(barra.locator("button:visible")).toHaveCount(4);
    await expect(page.locator("#btn-buscar")).toBeEnabled();
    await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
    const alto = await barra.evaluate((el) => el.offsetHeight);
    await titulo.evaluate((el) => { el.textContent = "Un libro con un título largo que ocupa más de una línea en un teléfono muy estrecho"; });
    expect(await barra.evaluate((el) => el.offsetHeight)).toBe(alto);
    expect(await titulo.evaluate((el) => el.clientWidth)).toBeGreaterThan(110);
    for (const el of [atras, page.locator("#btn-buscar"), notas, page.locator("#btn-aa")]) {
      await expect(el).toBeInViewport({ ratio: 1 });
      const caja = await el.boundingBox();
      expect(caja!.width).toBeGreaterThanOrEqual(44);
      expect(caja!.height).toBeGreaterThanOrEqual(44);
      expect(caja!.y + caja!.height).toBeLessThanOrEqual(alto);
    }
    const zona = page.locator("#zona-lectura");
    const caja = await zona.boundingBox();
    await notas.tap();
    await expect(page.locator("#hoja-cajon-libro")).toBeInViewport({ ratio: 1 });
    expect(await zona.boundingBox()).toEqual(caja);
    await page.touchscreen.tap(140, 150);
    await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
    await mostrarBarras(page);
    await notas.tap();
    await atras.tap();
    await expect(page.locator("#lista-libros .libro-abrir")).toBeVisible();
    for (const el of await principal.all()) await expect(el).toBeVisible();
    await expect(notas).toBeHidden();
    await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
  });

  test("en horizontal se puede usar el cajón desde el centro y después de girar la pantalla", async ({ page }) => {
    await abrirLibro(page);
    const notas = page.locator("#btn-notas");
    const cajon = page.locator("#hoja-cajon-libro");
    await notas.tap();
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(page.locator("body")).toHaveClass(/barras-visibles/);
    await expect(notas).toBeInViewport({ ratio: 1 });
    await expect(cajon).toBeInViewport({ ratio: 1 });
    await notas.tap();
    await expect(cajon).toBeHidden();
    await page.locator("#btn-siguiente").tap();
    await expect(notas).not.toBeInViewport();
    await page.touchscreen.tap(370, 180);
    await notas.tap();
    await page.locator("#btn-cajon-cuaderno").tap();
    await expect(cajon).toBeHidden();
    await expect(page.locator("#btn-nueva-entrada")).toBeInViewport({ ratio: 1 });
  });
});
