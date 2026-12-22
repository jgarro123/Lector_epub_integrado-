// Pruebas de extremo a extremo de la biblioteca (Fase 1).
import { mostrarBarras } from "./barras";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const PRUEBA = path.join(FIXTURES, "prueba.epub");
const CON_PORTADA = path.join(FIXTURES, "con-portada.epub");

// GitHub "responde" que no hay versiones: las pruebas no dependen de internet.
async function preparar(page: Page) {
  await page.route("https://api.github.com/**", (r) => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
}

const tarjetas = (page: Page) => page.locator("#lista-libros .libro");

test("añadir un libro lo abre, y al volver aparece en la biblioteca con su progreso", async ({ page }) => {
  await preparar(page);
  await expect(page.locator("#bienvenida")).toBeVisible();

  await page.locator("#selector").setInputFiles(PRUEBA);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await expect(page.locator("#progreso")).toContainText("%");
  await mostrarBarras(page);
  await page.locator("#btn-siguiente").click();

  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("#bienvenida")).toBeHidden();
  await expect(tarjetas(page)).toHaveCount(1);
  await expect(tarjetas(page).locator(".libro-titulo")).toHaveText("Libro de prueba");
  // El lugar donde vas, no un porcentaje (revisión visual del 21-12).
  await expect(tarjetas(page).locator(".libro-porcentaje")).toHaveText("Capítulo 1");
});

test("muestra autor y portada del EPUB, y el último leído va primero", async ({ page }) => {
  await preparar(page);
  await page.locator("#selector").setInputFiles([PRUEBA, CON_PORTADA]); // varios a la vez → biblioteca
  await expect(tarjetas(page)).toHaveCount(2);

  const conPortada = tarjetas(page).filter({ hasText: "Libro con portada" });
  await expect(conPortada.locator(".libro-autor")).toHaveText("Autora de Prueba");
  await expect(conPortada.locator("img.portada")).toBeVisible();
  await expect(tarjetas(page).filter({ hasText: "Libro de prueba" }).locator(".portada-vacia")).toBeVisible();

  // Abrir «Libro de prueba» lo convierte en el último leído.
  await tarjetas(page).filter({ hasText: "Libro de prueba" }).locator(".libro-abrir").click();
  await expect(page.locator("#progreso")).toContainText("%");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(tarjetas(page).first().locator(".libro-titulo")).toHaveText("Libro de prueba");
});

test("el mismo archivo con otro nombre no se duplica", async ({ page }) => {
  await preparar(page);
  await page.locator("#selector").setInputFiles(PRUEBA);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();

  await page.locator("#selector").setInputFiles({
    name: "copia con otro nombre.epub",
    mimeType: "application/epub+zip",
    buffer: fs.readFileSync(PRUEBA),
  });
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(tarjetas(page)).toHaveCount(1);
});

test("volver durante la apertura permite reabrir el mismo libro antes de que termine la vista anterior", async ({ page }) => {
  await preparar(page);
  await page.evaluate(() => {
    const prototipo = customElements.get("foliate-view")!.prototype;
    const iniciar = prototipo.init;
    prototipo.init = async function (...args: unknown[]) {
      prototipo.init = iniciar;
      await iniciar.apply(this, args);
      await new Promise<void>(resolver => {
        window.addEventListener("liberar-vista", () => resolver(), { once: true });
        document.body.dataset.primeraVista = "esperando";
      });
      document.body.dataset.primeraVista = "terminada";
    };
  });
  await page.locator("#selector").setInputFiles(PRUEBA);
  await expect(page.locator("body")).toHaveAttribute("data-primera-vista", "esperando");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await page.locator(".libro-abrir").click();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await expect(page.locator("#progreso")).toContainText("%");
  await page.evaluate(() => window.dispatchEvent(new Event("liberar-vista")));
  await expect(page.locator("body")).toHaveAttribute("data-primera-vista", "terminada");
  await expect(page.locator("foliate-view")).toHaveCount(1);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("foliate-view")).toHaveCount(0);
  await expect(tarjetas(page)).toHaveCount(1);
});

test("quitar un libro pide un segundo toque", async ({ page }) => {
  await preparar(page);
  await page.locator("#selector").setInputFiles([PRUEBA, CON_PORTADA]);
  await expect(tarjetas(page)).toHaveCount(2);

  const quitar = tarjetas(page).filter({ hasText: "Libro con portada" }).locator(".libro-quitar");
  await quitar.click();
  await expect(quitar).toHaveText("¿Quitar de este dispositivo? Tus notas se conservan");
  await expect(tarjetas(page)).toHaveCount(2); // el primer toque no borra nada
  await quitar.click();
  await expect(tarjetas(page)).toHaveCount(1);
});

test("si vuelves a la biblioteca, la app arranca en la biblioteca", async ({ page }) => {
  await preparar(page);
  await page.locator("#selector").setInputFiles(PRUEBA);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();

  await page.reload();
  await expect(tarjetas(page)).toHaveCount(1);
  await expect(page.locator("#zona-lectura")).toBeHidden();
});

test("el aviso de versión nueva sale aunque haya un libro abierto", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      json: {
        tag_name: "v99.0.0",
        html_url: "https://github.com/x/y/releases/tag/v99.0.0",
        draft: false,
        prerelease: false,
        assets: [],
      },
    }),
  );
  await page.goto("/");
  await page.locator("#selector").setInputFiles(PRUEBA);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
  await page.reload(); // arranca reabriendo el libro
  await mostrarBarras(page);
  await expect(page.locator("#aviso-version")).toBeVisible();
  await expect(page.locator("#titulo-libro")).toHaveText("Libro de prueba");
});

test("guarda el color de la portada y el día de lectura", async ({ page }) => {
  await preparar(page);
  await page.locator("#selector").setInputFiles(CON_PORTADA);
  await expect(page.locator("#progreso")).toContainText("%");
  await mostrarBarras(page);
  await page.locator("#btn-siguiente").click();
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();

  // La portada de prueba es morada (#7a4fb5): ese debe ser el color del libro.
  const color = await tarjetas(page).first().evaluate((li) => (li as HTMLElement).style.getPropertyValue("--color-libro"));
  expect(color).toBe("#7a4fb5");

  // El día de hoy quedó registrado en la tabla «lecturas» de IndexedDB.
  const dias = await page.evaluate(
    () =>
      new Promise<unknown[]>((resolver) => {
        const peticion = indexedDB.open("mi-lector");
        peticion.onsuccess = () => {
          const lectura = peticion.result.transaction("lecturas").objectStore("lecturas").getAll();
          lectura.onsuccess = () => resolver(lectura.result);
        };
      }),
  );
  expect(dias).toHaveLength(1);
});
