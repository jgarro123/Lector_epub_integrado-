// Pruebas de extremo a extremo del motor de temas y del estilo «Ficha» (docs/diseno.md).
import { mostrarBarras } from "./barras";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LIBRO = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "prueba.epub");

async function preparar(page: Page) {
  await page.route("https://api.github.com/**", (r) => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
}

// Valor de una variable del tema en <html>.
const variable = (page: Page, nombre: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), nombre);

// Color de texto calculado (rgb) de un color CSS, para comparar con lo que hay dentro del libro.
const rgbDe = (page: Page, css: string) =>
  page.evaluate((c) => {
    const s = document.createElement("span");
    s.style.color = c;
    document.body.append(s);
    const rgb = getComputedStyle(s).color;
    s.remove();
    return rgb;
  }, css);

// Color del texto dentro del capítulo abierto (foliate dibuja cada capítulo en su propio documento).
const colorDelLibro = (page: Page) =>
  page.evaluate(() => {
    const vista = document.querySelector("foliate-view") as HTMLElement & {
      renderer: { getContents(): { doc: Document }[] };
    };
    const doc = vista.renderer.getContents()[0].doc;
    return doc.defaultView!.getComputedStyle(doc.body).color;
  });

test("en claro aplica la paleta Manila y la letra de cada mundo", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await preparar(page);
  expect(await variable(page, "--papel")).toBe("#ebe2cc");
  expect(await page.locator("html").getAttribute("data-modo")).toBe("claro");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#ebe2cc");

  // El archivo, a máquina; la página, en Newsreader. Ambas fuentes vienen con la app.
  await expect(page.locator("#barra")).toHaveCSS("font-family", /IBM Plex Mono/);
  await expect(page.locator("#bienvenida p").first()).toHaveCSS("font-family", /Newsreader/);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('14px "IBM Plex Mono"'))).toBe(true);
});

test("sigue al modo oscuro del dispositivo, también con un libro abierto", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await preparar(page);
  await page.locator("#selector").setInputFiles(LIBRO);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await expect(page.locator("#progreso")).toContainText("%");
  expect(await colorDelLibro(page)).toBe(await rgbDe(page, "var(--tinta)"));

  // El dispositivo pasa a oscuro: la app y el interior del libro cambian sin recargar.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => variable(page, "--papel")).toBe("#1e1d1a");
  expect(await page.locator("html").getAttribute("data-modo")).toBe("oscuro");
  await expect.poll(async () => (await colorDelLibro(page)) === (await rgbDe(page, "var(--tinta)"))).toBe(true);
});

test("cada ficha de la biblioteca lleva su signatura, sacada de la huella del libro", async ({ page }) => {
  await preparar(page);
  await page.locator("#selector").setInputFiles(LIBRO);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();

  const ficha = page.locator("#lista-libros .libro").first();
  const id = (await ficha.getAttribute("data-libro-id"))!;
  await expect(ficha.locator(".libro-signatura")).toHaveText(`${id.slice(0, 4)}·${id.slice(4, 8)}`);
});

test("las marcas del libro se mezclan como un resaltador de día y se atenúan de noche", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await preparar(page);
  await page.locator("#selector").setInputFiles(LIBRO);
  await expect(page.locator("#progreso")).toContainText("%");
  const mezcla = () =>
    page.evaluate(() => getComputedStyle(document.querySelector("foliate-view")!).getPropertyValue("--overlayer-highlight-blend-mode").trim());
  expect(await mezcla()).toBe("multiply");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(mezcla).toBe("normal");
});

test("el navegador no hace zoom al pellizcar: la app no se encoge ni se queda pegada a un lado", async ({ page }) => {
  await preparar(page);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /user-scalable=no/);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /maximum-scale=1/);
  await expect(page.locator("html")).toHaveCSS("touch-action", "pan-x pan-y");
  // Y dentro del libro, igual.
  await page.locator("#selector").setInputFiles(LIBRO);
  await expect(page.locator("#progreso")).toContainText("%");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const vista = document.querySelector("foliate-view") as HTMLElement & { renderer: { getContents(): { doc: Document }[] } };
        const doc = vista.renderer.getContents()[0].doc;
        return doc.defaultView!.getComputedStyle(doc.documentElement).touchAction;
      }),
    )
    .toBe("pan-x pan-y");
});
