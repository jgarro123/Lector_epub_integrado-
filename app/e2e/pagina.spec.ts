// Pruebas de extremo a extremo del panel «Aa»: la página a tu medida, mientras lees.
import { mostrarBarras } from "./barras";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LIBRO = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "prueba.epub");

async function abrirLibro(page: Page) {
  await page.route("https://api.github.com/**", (r) => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(LIBRO);
  await expect(page.locator("#progreso")).toContainText("%");
}

// Estilo calculado del primer párrafo del capítulo abierto (dentro del documento de foliate).
const parrafo = (page: Page) =>
  page.evaluate(() => {
    const vista = document.querySelector("foliate-view") as HTMLElement & {
      renderer: HTMLElement & { getContents(): { doc: Document }[] };
    };
    const doc = vista.renderer.getContents()[0].doc;
    const s = doc.defaultView!.getComputedStyle(doc.querySelector("p")!);
    return { letra: s.fontFamily, tam: s.fontSize, alineacion: s.textAlign, gap: vista.renderer.getAttribute("gap") };
  });

test("«Aa» abre los ajustes de letra, tamaño y márgenes del libro", async ({ page }) => {
  await abrirLibro(page);
  await mostrarBarras(page);
  await expect(page.locator("#btn-aa")).toBeVisible();
  await page.locator("#btn-aa").click();
  const panel = page.locator("#panel-pagina");
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-fuente="newsreader"]')).toHaveAttribute("aria-pressed", "true");

  await panel.locator('[data-fuente="literata"]').click();
  await panel.locator('[data-paso="1"]').click();
  // Lo de todos los días está a la vista; lo demás, en «Más ajustes».
  await expect(panel.locator("h3:visible")).toHaveText([/Tamaño/, /Letra/, /Márgenes/, /Tema/, /Modo/]);
  await panel.getByText("Más ajustes").click();
  await panel.locator('[data-alineacion="bandera"]').click();
  await panel.locator('[data-margen="estrecho"]').click();

  await expect.poll(async () => (await parrafo(page)).letra).toContain("Lectura Literata");
  const p = await parrafo(page);
  expect(p.tam).toBe("20px"); // el PC parte de 19 px
  expect(p.alineacion).toBe("left");
  expect(p.gap).toBe("4%");
  await expect(panel.locator('[data-fuente="literata"]')).toHaveAttribute("aria-pressed", "true");
});

test("lo elegido vale para todos los libros y se recuerda al volver a abrir la app", async ({ page }) => {
  await abrirLibro(page);
  await mostrarBarras(page);
  await page.locator("#btn-aa").click();
  await page.locator('#panel-pagina [data-fuente="eb-garamond"]').click();
  await expect.poll(async () => (await parrafo(page)).letra).toContain("EB Garamond");

  await page.reload();
  await expect(page.locator("#progreso")).toContainText("%");
  await expect.poll(async () => (await parrafo(page)).letra).toContain("EB Garamond");
});

test("desde el panel se cambia el tema y el modo", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await abrirLibro(page);
  await mostrarBarras(page);
  await page.locator("#btn-aa").click();
  await page.locator('#panel-pagina [data-modo="oscuro"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-modo", "oscuro");
  await page.locator('#panel-pagina [data-tema="papel-copia"]').click();
  const papel = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--papel").trim());
  await expect.poll(papel).toBe("#171a22"); // Papel copia, oscuro
  await page.locator('#panel-pagina [data-modo="sistema"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-modo", "claro");
});

test("el acceso a ajustes de lectura no aparece en la biblioteca", async ({ page }) => {
  await abrirLibro(page);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("#btn-aa")).toBeHidden();
});

test("en pantallas bajas (celular en horizontal) las barras se esconden y el centro las muestra", async ({ page }) => {
  await page.setViewportSize({ width: 860, height: 400 });
  await abrirLibro(page);
  const barra = page.locator("#barra");
  const enPantalla = async () => {
    const caja = await barra.boundingBox();
    return caja !== null && caja.y + caja.height > 1;
  };
  await expect.poll(enPantalla).toBe(false); // escondida arriba: el libro ocupa toda la pantalla
  await expect(page.locator("#btn-barras")).toHaveCount(0);

  await page.mouse.click(430, 200);
  await expect.poll(enPantalla).toBe(true);
  await expect(page.locator("#btn-aa")).toBeInViewport();

  // Al pasar de página, se vuelven a esconder.
  await page.locator("#btn-siguiente").click();
  await expect.poll(enPantalla).toBe(false);
});

test("en pantallas normales tampoco hay pestaña y las barras se piden al tocar el centro", async ({ page }) => {
  await abrirLibro(page);
  await expect(page.locator("#btn-barras")).toBeHidden();
  await expect(page.locator("#barra")).toBeHidden();
  await mostrarBarras(page);
  await expect(page.locator("#barra")).toBeInViewport();
});
