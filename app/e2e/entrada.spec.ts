// El libro que se abre al arrancar la app. Las demás pruebas la apagan (playwright.config.ts).
import { mostrarBarras } from "./barras";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const LIBROS = ["prueba.epub", "con-portada.epub"].map(f => path.join(FIXTURES, f));

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" })));

const entrada = (page: Page) => page.locator("#entrada");
/** ¿Ya se ve el dibujo? Lleva una firma de lo pintado, para notar si se mueve. */
const dibujo = (page: Page) => page.evaluate(() => document.querySelector<HTMLCanvasElement>("#entrada canvas")?.toDataURL() ?? "");

test("se ve entera, se mueve y se va sola", async ({ page }) => {
  await page.goto("/");
  await expect(entrada(page)).toBeVisible();
  await expect.poll(() => dibujo(page)).not.toBe("");
  // Tapa toda la pantalla y el dibujo cabe en ella.
  const medidas = await page.evaluate(() => {
    const capa = document.getElementById("entrada")!.getBoundingClientRect(), lona = document.querySelector("#entrada canvas")!.getBoundingClientRect();
    return { capa: [capa.width, capa.height], lona: [lona.left, lona.top, lona.right, lona.bottom] };
  });
  expect(medidas.capa).toEqual([1000, 700]);
  expect(Math.min(medidas.lona[0], medidas.lona[1])).toBeGreaterThanOrEqual(0);
  expect(medidas.lona[2]).toBeLessThanOrEqual(1000);
  expect(medidas.lona[3]).toBeLessThanOrEqual(700);
  const antes = await dibujo(page);
  await expect.poll(() => dibujo(page)).not.toBe(antes);

  await expect(entrada(page)).toHaveCount(0, { timeout: 7000 });
  await expect(page.locator("#bienvenida")).toBeVisible();
});

test("un toque la quita, y el toque no llega a lo de debajo", async ({ page }) => {
  await page.goto("/");
  await page.locator("#lista-libros").waitFor({ state: "attached" });
  const { x, y, width, height } = (await page.locator("#pestana-notas").boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(entrada(page)).toHaveCount(0, { timeout: 2000 }); // mucho antes de que acabe sola
  await expect(page.locator("#pestana-libros")).toHaveAttribute("aria-selected", "true");
});

test("debajo ya se abre el último libro, y no se repite al volver a la biblioteca", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Escape"); // una tecla también la quita
  await expect(entrada(page)).toHaveCount(0, { timeout: 2000 });
  await page.locator("#selector").setInputFiles(LIBROS[0]);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");

  await page.reload();
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await expect(entrada(page)).toBeVisible(); // el libro ya estaba listo y la entrada seguía
  await page.mouse.click(500, 350);
  await expect(entrada(page)).toHaveCount(0, { timeout: 2000 });

  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("#aguila")).toBeVisible();
  await expect(entrada(page)).toHaveCount(0);
});

test("el águila espera a que termine", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Escape");
  await page.locator("#selector").setInputFiles(LIBROS);
  await expect(page.locator("#aguila")).toBeVisible();

  await page.reload();
  await expect(page.locator("#lista-libros .libro")).toHaveCount(2);
  await expect(entrada(page)).toBeVisible();
  await expect(page.locator("#aguila")).toHaveCount(0);
  await page.mouse.click(500, 350);
  await expect(page.locator("#aguila")).toBeVisible();
});

test("no sale con las animaciones apagadas, ni se queda delante si faltan las imágenes", async ({ page }) => {
  await page.route("**/secuencias/entrada/**", r => r.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  await expect(entrada(page)).toHaveCount(0, { timeout: 2500 });

  await page.unroute("**/secuencias/entrada/**");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator("#bienvenida")).toBeVisible();
  await expect(entrada(page)).toHaveCount(0, { timeout: 500 });
});
