// Tocar una marca y cambiarle el color: dos toques, sin desplazarse. Juan lo usa mucho.
// «toBeVisible» no basta: da por visible un botón que quedó fuera de la ficha, más abajo.
import { test, expect, type Page } from "@playwright/test";
import { abrir, seleccionar, type Vista } from "./ayudas-cajon";
import type { Escrita } from "../src/core/escritas";
import type { Nota } from "../src/core/notas";

const LARGO = Array.from({ length: 9 }, (_, i) => `Párrafo ${i + 1}: una idea que se extiende lo suficiente para ocupar varios renglones de la ficha.`).join("\n\n");
const CASOS = [
  { caso: "sin texto", contenido: "", tinta: false },
  { caso: "con texto corto", contenido: "Volver aquí.", tinta: false },
  { caso: "con texto largo", contenido: LARGO, tinta: false },
  { caso: "a mano", contenido: "", tinta: true },
  { caso: "a mano y con texto largo", contenido: LARGO, tinta: true },
];

const leer = (page: Page) => page.evaluate(() => new Promise<Nota[]>((listo, fallo) => {
  const bd = indexedDB.open("mi-lector");
  bd.onsuccess = () => {
    const todas = bd.result.transaction("notas").objectStore("notas").getAll();
    bd.result.close();
    todas.onsuccess = () => listo(todas.result);
    todas.onerror = () => fallo(todas.error);
  };
}));

/** Deja la única nota con ese texto y, si se pide, con una hoja entera escrita a mano. */
async function dejar(page: Page, contenido: string, tinta: boolean) {
  const [nota] = await leer(page);
  await page.evaluate(async ({ nota, tinta }) => {
    const lienzo = new OffscreenCanvas(800, 1100);
    const c = lienzo.getContext("2d")!;
    c.fillStyle = "#fdfcf7";
    c.fillRect(0, 0, 800, 1100);
    c.fillStyle = "#1d2a57";
    for (let y = 100; y < 1050; y += 60) c.fillRect(60, y, 600, 8);
    const imagen = await lienzo.convertToBlob({ type: "image/webp" });
    const escrita: Escrita = {
      cuadernoId: "milector-pasaje-" + nota.id, tipo: "pasaje", libroId: nota.libroId, notaId: nota.id, vista: true,
      estado: "activa", paginas: tinta ? [{ paginaId: "hoja", marca: "a1", escrita: true, estado: "activa" }] : [],
    };
    await new Promise<void>((listo, fallo) => {
      const bd = indexedDB.open("mi-lector");
      bd.onsuccess = () => {
        const tx = bd.result.transaction(["notas", "datos"], "readwrite");
        tx.objectStore("notas").put(nota);
        tx.objectStore("datos").put(escrita, "escrita:" + escrita.cuadernoId);
        tx.objectStore("datos").put(imagen, "hoja-escrita:hoja");
        tx.oncomplete = () => { bd.result.close(); listo(); };
        tx.onabort = () => fallo(tx.error);
      };
    });
  }, { nota: { ...nota, contenido }, tinta });
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
}

/** Un toque en las palabras marcadas, y la ficha ya quieta con todo cargado. */
async function tocarMarca(page: Page, conHoja = false) {
  await page.locator("foliate-view").evaluate(async el => {
    const doc = (el as Vista).lastLocation.range.startContainer.ownerDocument!;
    await doc.fonts.ready;
    const rango = doc.createRange();
    const texto = doc.querySelector("p")!.firstChild!;
    rango.setStart(texto, 4);
    rango.setEnd(texto, 7);
    const r = rango.getBoundingClientRect();
    const punto = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true };
    doc.elementFromPoint(punto.clientX, punto.clientY)!.dispatchEvent(new MouseEvent("click", punto));
  });
  const globo = page.locator("#globo-nota");
  await expect(globo).toBeVisible();
  await expect(page.locator("#colores-globo button")).toHaveCount(5);
  if (conHoja) await expect.poll(() => globo.locator(".paginas-escritas img").evaluate((i: HTMLImageElement) => i.naturalHeight)).toBeGreaterThan(0);
  await globo.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
}

/** Los colores que no se ven enteros o que otra cosa tapa. Lo normal es que no haya ninguno. */
const fueraDeAlcance = (page: Page) => page.locator("#colores-globo button, #globo-nota .color-amplio").evaluateAll(els => els.filter(el => {
  const r = el.getBoundingClientRect();
  return [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]]
    .some(([x, y]) => !el.contains(document.elementFromPoint(x, y)));
}).map(el => (el as HTMLElement).dataset.color ?? "+"));

/** De qué color se ve la marca en la página. */
const enElLibro = (page: Page) => page.locator("foliate-view").evaluate(el => {
  const vista = el as Vista & { renderer: { getContents(): { overlayer: { element: SVGElement } }[] } };
  return vista.renderer.getContents().map(c => c.overlayer.element.querySelector("[fill^='#']")?.getAttribute("fill")).join("");
});

/** Toca un color con el ratón, sin que Playwright desplace la ficha para encontrarlo. */
async function tocarColor(page: Page, n: number) {
  const boton = page.locator("#colores-globo button").nth(n);
  const { x, y, width, height } = (await boton.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(boton).toHaveAttribute("aria-pressed", "true");
  return (await boton.getAttribute("data-color"))!;
}

async function unaMarca(page: Page) {
  await abrir(page);
  await seleccionar(page);
  await page.locator("#colores-seleccion button").first().click();
  await expect(page.locator(".regla-marca")).toHaveCount(1);
}

for (const [aparato, width, height] of [
  ["teléfono", 390, 844], ["teléfono girado", 844, 390], ["tablet", 800, 1280], ["tablet girada", 1280, 800],
] as const) {
  // Una prueba por caso: juntas tardaban tanto que con el PC ocupado se agotaba el tiempo.
  test.describe(`${aparato}: un toque en la marca y otro en el color`, () => {
    test.use({ viewport: { width, height } });
    for (const [i, { caso, contenido, tinta }] of CASOS.entries()) test(caso, async ({ page }) => {
      await unaMarca(page);
      await dejar(page, contenido, tinta);
      await tocarMarca(page, tinta);
      expect(await fueraDeAlcance(page)).toEqual([]);
      const [antes] = await leer(page);
      const color = await tocarColor(page, 1 + i % 4);
      await expect.poll(async () => (await leer(page))[0].color).toBe(color);
      await expect.poll(() => enElLibro(page)).toBe(color);
      const [despues] = await leer(page);
      expect({ ...despues, color: antes.color, version: 0, actualizadoEn: "" }).toEqual({ ...antes, version: 0, actualizadoEn: "" });
      // Sigue ahí al volver a abrir el libro.
      await page.reload();
      await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
      await tocarMarca(page, tinta);
      await expect(page.locator(`#colores-globo [data-color="${color}"]`)).toHaveAttribute("aria-pressed", "true");
    });
  });
}

test("con el teclado abierto se cambia el color y se sigue escribiendo en el mismo punto", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unaMarca(page);
  await dejar(page, LARGO, false);
  await tocarMarca(page);
  await page.locator("#globo-contenido p").first().click();
  await page.setViewportSize({ width: 390, height: 470 }); // Android encoge la ventana para el teclado
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Empiezo");
  expect(await fueraDeAlcance(page)).toEqual([]);
  const color = await tocarColor(page, 3);
  await page.keyboard.type(" y sigo.");
  await page.screenshot({ path: info.outputPath("teclado.png") });
  await expect.poll(async () => (await leer(page))[0]).toMatchObject({ color, contenido: LARGO + " Empiezo y sigo." });
});

test("lo que se escribe mientras se guarda el color no se pierde", async ({ page }) => {
  await unaMarca(page);
  await tocarMarca(page);
  await page.locator("#editor-nota").fill("Una idea");
  // Letras que llegan justo después del toque, antes de que termine de guardarse.
  await page.evaluate(() => {
    document.querySelectorAll<HTMLElement>("#colores-globo button")[2].click();
    const editor = document.querySelector<HTMLTextAreaElement>("#editor-nota")!;
    editor.value += " a medias";
    editor.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  await expect(page.locator("#colores-globo button").nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#editor-nota")).toHaveValue("Una idea a medias");
  await expect.poll(async () => (await leer(page))[0].contenido).toBe("Una idea a medias");
});

test("con varias notas en el pasaje solo cambia la que se está viendo", async ({ page }) => {
  await unaMarca(page);
  const [primera] = await leer(page);
  await page.evaluate(nota => new Promise<void>(listo => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction("notas", "readwrite");
      tx.objectStore("notas").put({ ...nota, id: "segunda", contenido: "La segunda", creadoEn: "2099-01-01T00:00:00.000Z" });
      tx.oncomplete = () => { bd.result.close(); listo(); };
    };
  }), primera);
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await tocarMarca(page);
  // Al pasar de nota los colores se pintan de nuevo un instante después que el texto: se marcan los
  // de la primera y se espera a que ya no estén, para no medir un botón que está a punto de quitarse.
  await page.locator("#colores-globo button").evaluateAll(els => els.forEach(el => el.setAttribute("data-anterior", "")));
  await page.locator("#btn-nota-siguiente").click();
  await expect(page.locator("#globo-contenido")).toHaveText("La segunda");
  await expect(page.locator("#colores-globo [data-anterior]")).toHaveCount(0);
  await expect(page.locator("#colores-globo button")).toHaveCount(5);
  const color = await tocarColor(page, 4);
  await expect.poll(async () => (await leer(page)).find(n => n.id === "segunda")!.color).toBe(color);
  expect((await leer(page)).find(n => n.id === primera.id)).toEqual(primera);
  await expect(page.locator("#globo-contador")).toHaveText("2 de 2");
});
