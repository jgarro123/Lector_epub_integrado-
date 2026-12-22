// De una foto de un libro de papel a un subrayado (docs/foto-subrayado.md). La cámara es simulada:
// el lector de Android (ML Kit) solo se puede probar en un aparato.
import { expect, test, type Page } from "@playwright/test";
import { abrir, guardado, guardadoQuieto } from "./ayudas-cajon";
import { abrirFaro, arrastrar, CELULAR, centro, enLaCamara, fotografiar, senalar, simularCamara } from "./ayudas-foto";
import { mostrarBarras } from "./barras";
import type { Nota } from "../src/core/notas";

// Con las erratas de un lector de fotos: tildes perdidas, un guion de fin de renglón y una letra cambiada.
const CARTON = ["Marcos llegó con la niebla. Traia una ma-", "leta de cartón, dos 1ibros mojados y la", "costumbre de pedir perdón antes de"];
const CITA_CARTON = "Traía una maleta de cartón, dos libros mojados y la costumbre de pedir perdón";

const pantalla = (page: Page) => page.locator("#pantalla-foto");
const estado = (page: Page) => page.locator("#estado-foto");
const buscar = (page: Page) => page.locator("#btn-buscar-foto").click();
const barra = (page: Page) => page.locator("#barra-seleccion");
const opciones = (page: Page) => page.locator("#opciones-foto button");

const notas = (page: Page) => page.evaluate(() => new Promise<Nota[]>((resolve, reject) => {
  const db = indexedDB.open("mi-lector");
  db.onerror = () => reject(db.error);
  db.onsuccess = () => {
    const q = db.result.transaction("notas").objectStore("notas").getAll();
    q.onsuccess = () => resolve(q.result);
    db.result.close();
  };
}));

const seleccionado = (page: Page) => page.locator("foliate-view").evaluate(el => {
  const vista = el as HTMLElement & { renderer: { getContents(): { doc: Document }[] } };
  return vista.renderer.getContents().map(({ doc }) => doc.getSelection()?.toString() ?? "").join("").replace(/\s+/g, " ");
});

const subrayar = (page: Page) => page.locator("#barra-seleccion .colores button").first().click();

test.describe("en Android", () => {
  test.use(CELULAR);
  test.beforeEach(({ page }) => simularCamara(page));

  test("encuentra el pasaje, lo deja seleccionado y solo se guarda al subrayarlo", async ({ page }) => {
    await abrirFaro(page);
    const antes = await guardadoQuieto(page);
    await fotografiar(page, CARTON);
    await senalar(page, 5, 19);
    await expect(page.locator("#leido-foto")).toContainText("Traia una maleta de cartón");
    await buscar(page);

    await expect(pantalla(page)).toBeHidden();
    await expect(barra(page)).toBeVisible();
    await expect(page.locator("#progreso")).toContainText("Capítulo 2");
    expect(await seleccionado(page)).toBe(CITA_CARTON);
    await expect(page.locator(".tirador:visible")).toHaveCount(2);
    expect(await notas(page)).toEqual([]);

    await subrayar(page);
    await expect.poll(() => notas(page)).toHaveLength(1);
    const [nota] = await notas(page);
    expect(nota.ancla?.cita).toBe(CITA_CARTON); // lo que dice el EPUB, no lo que leyó la foto
    expect(nota.tipo).toBe("subrayado");
    // Ir al pasaje no es leer, y se puede volver. La foto ya no hace falta.
    expect(await guardado(page)).toEqual(antes);
    await expect(page.locator("#btn-volver-salto")).toBeVisible();
    await expect(page.locator("#btn-volver-foto")).toBeHidden();
    await expect(page.locator(".tirador:visible")).toHaveCount(0);
    await page.locator("#btn-volver-salto").click();
    await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  });

  test("los bordes se corrigen en la foto y en el libro", async ({ page }) => {
    await abrirFaro(page);
    await fotografiar(page, CARTON);
    await senalar(page, 9, 12);
    // En la foto, el tirador del final llega hasta «mojados».
    const fin = await centro(page, ".tirador-foto[data-extremo=fin]");
    await arrastrar(page, fin, { x: (await centro(page, "#palabras-foto rect", 13)).x, y: fin.y });
    await expect(page.locator("#leido-foto")).toHaveText("de cartón, dos 1ibros mojados");
    await buscar(page);
    await expect(barra(page)).toBeVisible();
    expect(await seleccionado(page)).toBe("de cartón, dos libros mojados");

    // En el libro, el del principio se adelanta hasta «maleta».
    const inicio = await centro(page, ".tirador[data-extremo=inicio]");
    await arrastrar(page, inicio, { x: inicio.x - 60, y: inicio.y });
    await expect.poll(() => seleccionado(page)).toMatch(/maleta de cartón, dos libros mojados$/);
    await expect(barra(page)).toBeVisible();
    const cita = await seleccionado(page);
    await subrayar(page);
    await expect.poll(async () => (await notas(page))[0]?.ancla?.cita).toBe(cita);
  });

  test("si hay varios sitios parecidos se elige, y el más cercano va primero", async ({ page }) => {
    await abrirFaro(page);
    await fotografiar(page, ["Y entonces la lámpara volvió", "a encenderse sola."]);
    await senalar(page, 0, 7);
    await buscar(page);
    await expect(estado(page)).toContainText("varios sitios");
    await expect(opciones(page)).toHaveCount(2);
    await expect(opciones(page).nth(0)).toContainText("Capítulo 1");
    await expect(opciones(page).nth(1)).toContainText("Capítulo 3");
    // Lo que rodea a lo no leído no se enseña.
    await expect(opciones(page).nth(1)).not.toContainText("despiertos");
    await expect(pantalla(page)).toBeVisible();
    await opciones(page).nth(1).click();
    await expect(page.locator("#progreso")).toContainText("Capítulo 3");
    await expect(barra(page)).toBeVisible();
    expect(await seleccionado(page)).toBe("Y entonces la lámpara volvió a encenderse sola.");
  });

  test("con pocas palabras pregunta en vez de adivinar", async ({ page }) => {
    await abrirFaro(page);
    await fotografiar(page, CARTON);
    await senalar(page, 13, 14);
    await buscar(page);
    await expect(estado(page)).toContainText("algunas palabras más");
    await senalar(page, 11, 13); // tres palabras: puede ser, pero lo confirma la persona
    await buscar(page);
    await expect(opciones(page)).toHaveCount(1);
    await expect(estado(page)).toContainText("¿Es este?");
    await expect(pantalla(page)).toBeVisible();
  });

  test("si no está lo dice, conserva la foto y deja probar con otras palabras", async ({ page }) => {
    await abrirFaro(page);
    await fotografiar(page, ["En un lugar de la Mancha, de cuyo nombre", "no quiero acordarme", "costumbre de pedir perdón antes de sentarse."]);
    await senalar(page, 0, 11);
    await buscar(page);
    await expect(estado(page)).toContainText("otra edición o traducción");
    await expect(page.locator("#imagen-foto")).toHaveAttribute("src", /^data:image\/jpeg/);
    await senalar(page, 12, 18);
    await buscar(page);
    await expect(barra(page)).toBeVisible();
    expect(await seleccionado(page)).toBe("costumbre de pedir perdón antes de sentarse.");
  });

  test("cancelar no deja nota, y desde el libro se puede volver a la foto", async ({ page }) => {
    await abrirFaro(page);
    await fotografiar(page, CARTON);
    await senalar(page, 5, 20);
    await buscar(page);
    await expect(barra(page)).toBeVisible();
    await page.touchscreen.tap(200, 640); // tocar la página quita la selección
    await expect(barra(page)).toBeHidden();
    await expect(page.locator(".tirador:visible")).toHaveCount(0);
    await page.locator("#btn-volver-foto").click();
    await expect(pantalla(page)).toBeVisible();
    await expect(page.locator("#palabras-foto .elegida")).toHaveCount(16);

    // Repetir y arrepentirse conserva la foto que había.
    await enLaCamara(page, "");
    await page.locator("#btn-repetir-foto").click();
    await expect(page.locator("#palabras-foto .elegida")).toHaveCount(16);
    await page.keyboard.press("Escape");
    await expect(pantalla(page)).toBeHidden();
    await expect(page.locator("#imagen-foto")).not.toHaveAttribute("src");
    await expect(page.locator("#btn-volver-foto")).toBeHidden();
    await expect(page.locator("#btn-volver-salto")).toBeVisible();
    expect(await notas(page)).toEqual([]);
  });

  test("sin foto o con la cámara averiada se vuelve a la lectura o se explica", async ({ page }) => {
    await abrirFaro(page);
    await enLaCamara(page, "");
    await mostrarBarras(page);
    await page.locator("#btn-buscar").click();
    await page.locator("#btn-foto").click();
    await expect(pantalla(page)).toBeHidden();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("mi-lector.foto-pendiente"))).toBeNull();

    await enLaCamara(page, "averiada");
    await mostrarBarras(page);
    await page.locator("#btn-buscar").click();
    await page.locator("#btn-foto").click();
    await expect(estado(page)).toContainText("No se pudo leer la foto");
    await enLaCamara(page, "sin-camara");
    await page.locator("#btn-repetir-foto").click();
    await expect(estado(page)).toContainText("no tiene una app de cámara");
  });

  test("si Android cierra la app con la cámara abierta, vuelve al libro con la foto", async ({ page }) => {
    await abrirFaro(page);
    const antes = await guardadoQuieto(page);
    await enLaCamara(page, "abierta");
    await mostrarBarras(page);
    await page.locator("#btn-buscar").click();
    await page.locator("#btn-foto").click();
    await expect(estado(page)).toContainText("Leyendo");
    await enLaCamara(page, CARTON);
    await page.reload();
    await expect(page.locator("#palabras-foto rect")).toHaveCount(22);
    await senalar(page, 5, 19);
    await buscar(page);
    await expect(barra(page)).toBeVisible();
    expect(await seleccionado(page)).toBe(CITA_CARTON);
    expect((await guardado(page)).progreso.cfi).toBe(antes.progreso.cfi);
    expect(await page.evaluate(() => localStorage.getItem("mi-lector.foto-pendiente"))).toBeNull();
  });

  test("con dos dedos se acerca la foto sin señalar palabras", async ({ page }) => {
    await abrirFaro(page);
    await fotografiar(page, CARTON);
    const ancho = () => page.locator("#imagen-foto").evaluate(el => el.getBoundingClientRect().width);
    const antes = await ancho();
    const cdp = await page.context().newCDPSession(page);
    const dedos = (a: number, b: number) => [{ x: a, y: 300, id: 0 }, { x: b, y: 300, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: dedos(180, 230) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: dedos(130, 280) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: dedos(80, 330) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(await ancho()).toBeGreaterThan(antes * 2);
    await expect(page.locator("#palabras-foto .elegida")).toHaveCount(0);
  });
});

test("en Windows no hay botón de foto", async ({ page }) => {
  await abrir(page);
  await mostrarBarras(page);
  await page.locator("#btn-buscar").click();
  await expect(page.locator("#campo-buscar, #hoja-busqueda input").first()).toBeVisible();
  await expect(page.locator("#btn-foto")).toBeHidden();
});
