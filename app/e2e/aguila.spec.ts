// El águila que se posa en la esquina de «Leyendo ahora».
import { mostrarBarras } from "./barras";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const LIBROS = ["prueba.epub", "con-portada.epub"].map(f => path.join(FIXTURES, f));

const SECUENCIAS = path.join(FIXTURES, "../../public/secuencias");

const aguila = (page: Page) => page.locator("#aguila");
const primera = (page: Page) => page.locator("#lista-libros .libro").first();

async function conLibros(page: Page) {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(LIBROS);
  await expect(page.locator("#lista-libros .libro")).toHaveCount(2);
}

/** Cuánto se aparta la base de la piedra de la esquina de la ficha, en píxeles. */
const desvio = (page: Page) => page.evaluate(() => {
  const dibujo = document.querySelector("#aguila canvas")!.getBoundingClientRect();
  const ficha = document.querySelector("#lista-libros .libro")!.getBoundingClientRect();
  return Math.max(Math.abs(dibujo.left + dibujo.width / 2 - ficha.left), Math.abs(dibujo.top + dibujo.height * 194 / 224 - ficha.top));
});

/** ¿Hay algo pintado? */
const pintada = (page: Page) => page.evaluate(() => {
  const lona = document.querySelector<HTMLCanvasElement>("#aguila canvas");
  return !!lona?.width && lona.getContext("2d")!.getImageData(0, 0, lona.width, lona.height).data.some(Boolean);
});

for (const cual of ["aguila", "entrada"]) test(`las imágenes de «${cual}» están completas, miden lo mismo y se ven una sola vez`, () => {
  const carpeta = path.join(SECUENCIAS, cual);
  const ficha = JSON.parse(fs.readFileSync(path.join(carpeta, "secuencia.json"), "utf8"));
  expect(ficha.bucle).toBe(false);
  const imagenes = fs.readdirSync(carpeta).filter(f => f.endsWith(".png")).sort();
  expect(imagenes).toEqual(Array.from({ length: ficha.fotogramas }, (_, i) => String(i + 1).padStart(4, "0") + ".png"));
  for (const imagen of imagenes) {
    const png = fs.readFileSync(path.join(carpeta, imagen));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], imagen).toEqual([ficha.ancho, ficha.alto]);
  }
});

for (const [nombre, viewport] of [["tablet", { width: 1280, height: 800 }], ["teléfono", { width: 390, height: 780 }]] as const) {
  test.describe("en " + nombre, () => {
    test.use({ viewport });

    test("se posa en la esquina de «Leyendo ahora» y la sigue si la ficha se mueve", async ({ page }) => {
      await conLibros(page);
      await expect.poll(() => pintada(page)).toBe(true);
      await expect.poll(() => desvio(page)).toBeLessThan(1.5);

      // La nota diaria asoma encima y empuja la ficha.
      await page.evaluate(() => { document.getElementById("sorpresa-diaria")!.hidden = false; });
      await expect.poll(() => desvio(page)).toBeLessThan(1.5);
      // No añade desplazamiento a lo ancho, aunque el dibujo se salga de la pantalla.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}

test("no estorba: lo que tapa se puede tocar", async ({ page }) => {
  await conLibros(page);
  await expect.poll(() => pintada(page)).toBe(true);
  const { x, y } = (await primera(page).boundingBox())!;
  await page.mouse.click(x + 40, y + 10); // debajo de la cola del águila
  await expect(page.locator("body")).toHaveAttribute("data-vista", "lector");
  await expect(aguila(page)).toHaveCount(0); // al leer no queda nada moviéndose

  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(aguila(page)).toBeVisible(); // y al volver, otra vez
});

test("se esconde en Notas, al bajar por la lista y al buscar", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 420 });
  await conLibros(page);
  await expect(aguila(page)).toBeVisible();

  await page.locator("#pestana-notas").click();
  await expect(aguila(page)).toBeHidden();
  await page.locator("#pestana-libros").click();
  await expect(aguila(page)).toBeVisible();

  const bajar = (y: number) => page.locator("#biblioteca").evaluate((caja, y) => { caja.scrollTop = y; }, y);
  await bajar(300);
  await expect(aguila(page)).toBeHidden();
  await bajar(0);
  await expect(aguila(page)).toBeVisible();

  await page.locator("#btn-buscar-libros").click();
  await page.locator("#buscar-libros").fill("portada");
  await expect(page.locator("#lista-libros .libro")).toHaveCount(1);
  await expect(aguila(page)).toBeHidden(); // ya no hay «Leyendo ahora»
});

test("con las animaciones apagadas se ve posada y quieta", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await conLibros(page);
  await expect.poll(() => pintada(page)).toBe(true);
  const foto = () => page.locator("#aguila canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const antes = await foto();
  await page.waitForTimeout(700); // en ese tiempo habrían pasado tres imágenes
  expect(await foto()).toBe(antes);
});

test("si faltan las imágenes, la biblioteca funciona igual", async ({ page }) => {
  await page.route("**/secuencias/**", r => r.fulfill({ status: 404, body: "" }));
  await conLibros(page);
  await primera(page).locator(".libro-abrir").click();
  await expect(page.locator("body")).toHaveAttribute("data-vista", "lector");
});
