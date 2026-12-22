// Pruebas de extremo a extremo: la app completa en un navegador real.
// Se ejecutan con:  npm run test:e2e
import { mostrarBarras } from "./barras";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LIBRO = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "prueba.epub");

// Por defecto, GitHub "responde" que no hay versiones: las pruebas no dependen de internet.
async function sinVersionesPublicadas(page: Page) {
  await page.route("https://api.github.com/**", (ruta) => ruta.fulfill({ status: 404, body: "{}" }));
}

async function abrirLibro(page: Page) {
  await page.locator("#selector").setInputFiles(LIBRO);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
}

test("muestra la bienvenida al arrancar sin libro", async ({ page }) => {
  await sinVersionesPublicadas(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "MI lector" })).toBeVisible();
  await expect(page.locator("#aviso-version")).toBeHidden();
});

test("abre un EPUB y muestra el progreso", async ({ page }) => {
  await sinVersionesPublicadas(page);
  await page.goto("/");
  await abrirLibro(page);
  await expect(page.locator("#progreso")).toContainText("%");
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
});

test("pasar página hace avanzar el progreso", async ({ page }) => {
  await sinVersionesPublicadas(page);
  await page.goto("/");
  await abrirLibro(page);
  await expect(page.locator("#progreso")).toContainText("%");
  const antes = await page.locator("#progreso").textContent();
  await mostrarBarras(page);
  await page.locator("#btn-siguiente").click();
  await expect(page.locator("#progreso")).not.toHaveText(antes ?? "");
});

test("al recargar, reabre el último libro en la misma posición", async ({ page }) => {
  await sinVersionesPublicadas(page);
  await page.goto("/");
  await abrirLibro(page);
  // La página se desliza hasta su sitio: se espera a que llegue cada una antes de pedir la siguiente.
  for (let i = 0; i < 2; i++) {
    const anterior = await page.locator("#progreso").textContent();
    await mostrarBarras(page);
    await page.locator("#btn-siguiente").click();
    await expect(page.locator("#progreso")).not.toHaveText(anterior ?? "");
  }
  await page.waitForTimeout(500); // deja que se guarde la posición
  const posicion = await page.locator("#progreso").textContent();

  await page.reload();
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await expect(page.locator("#progreso")).toHaveText(posicion ?? "");
});

test("avisa cuando GitHub tiene una versión más nueva", async ({ page }) => {
  await page.route("https://api.github.com/**", (ruta) =>
    ruta.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        tag_name: "v99.0.0",
        html_url: "https://github.com/jgarro123/Lector_epub_integrado-/releases/tag/v99.0.0",
        draft: false,
        prerelease: false,
        assets: [{ name: "MI-lector-99.0.0-setup.exe", browser_download_url: "https://descarga/setup.exe" }],
      }),
    }),
  );
  await page.goto("/");
  await expect(page.locator("#aviso-version")).toBeVisible();
  await expect(page.locator("#aviso-texto")).toHaveText("Hay una versión nueva: v99.0.0");
  await page.locator("#btn-cerrar-aviso").click();
  await expect(page.locator("#aviso-version")).toBeHidden();
});
