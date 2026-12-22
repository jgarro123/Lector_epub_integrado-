// «Una nota te encuentra»: el mazo de la pestaña Notas y la fichita diaria entre los libros.
import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import type { Nota } from "../src/core/notas";
import { abrir, guardado, guardadoQuieto, irACapitulo } from "./ayudas-cajon";
import { mostrarBarras } from "./barras";

const HOY = new Date("2026-12-22T17:00:00Z");
const conPortada = fileURLToPath(new URL("./fixtures/con-portada.epub", import.meta.url));
const ficha = (page: Page) => page.locator("#nota-te-encontro");
const cita = (page: Page) => page.locator("#encontro-cita");
const relato = (page: Page) => page.locator("#encontro-relato");
const fichita = (page: Page) => page.locator("#sorpresa-diaria");

type Vista = HTMLElement & {
  getCFI(indice: number, rango?: Range): string;
  renderer: { getContents(): { doc: Document }[] };
};
type Sembrada = Partial<Nota> & { id: string; dias: number; capituloN?: number };

/** Abre el libro de prueba, le pone notas de hace tiempo y vuelve a la biblioteca. */
async function sembrar(page: Page, notas: Sembrada[]) {
  await page.clock.setFixedTime(HOY);
  await abrir(page);
  const anclas = [];
  for (const n of [3, 2, 1]) {
    await irACapitulo(page, n);
    anclas[n] = await page.locator("foliate-view").evaluate((el, i) => {
      const vista = el as Vista;
      const p = vista.renderer.getContents()[0].doc.querySelector("p")!;
      const rango = p.ownerDocument.createRange();
      rango.setStart(p.firstChild!, 0);
      rango.setEnd(p.firstChild!, 30);
      return { cfi: vista.getCFI(i, rango), fraccion: i / 3, cita: String(rango), prefijo: "", sufijo: "" };
    }, n - 1);
  }
  const { progreso } = await guardadoQuieto(page);
  const filas = notas.map(({ dias, capituloN = 3, ...n }) => {
    const creadoEn = new Date(HOY.getTime() - dias * 86_400_000).toISOString();
    return { libroId: progreso.libroId, tipo: "subrayado", ancla: anclas[capituloN], color: "#f2ca52", estilo: "fondo",
      contenido: "", etiquetas: [], autor: "yo", borrado: false, dispositivoId: "pc", creadoEn, modificadoEn: creadoEn, ...n };
  });
  await page.evaluate(filas => new Promise<void>((resolve, reject) => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction("notas", "readwrite");
      for (const n of filas) tx.objectStore("notas").put(n);
      tx.oncomplete = () => { bd.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), filas);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator(".libro-abrir")).toBeVisible();
}

async function irANotas(page: Page) {
  await page.getByRole("tab", { name: "Notas" }).click();
  await expect(relato(page)).toBeVisible();
}
const DOS: Sembrada[] = [
  { id: "sola", dias: 760 },
  { id: "comentada", dias: 200, contenido: "Volver a **esto**", capituloN: 2 },
];

test("sin notas, la pestaña dice de dónde saldrán y no ofrece botones", async ({ page }) => {
  await abrir(page);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(fichita(page)).toBeHidden();
  await page.getByRole("tab", { name: "Notas" }).click();
  await expect(page.locator("#sin-notas")).toContainText("volverán a encontrarte aquí");
  await expect(ficha(page)).toBeHidden();
  await expect(page.locator("#acciones-encuentro")).toBeHidden();
});

test("un subrayado solo llena la ficha, y su historia se cuenta sin cifras", async ({ page }) => {
  await sembrar(page, [{ id: "sola", dias: 760 }]);
  await irANotas(page);
  await expect(cita(page)).toBeVisible();
  await expect(page.locator("#encontro-texto")).toBeHidden();
  await expect(relato(page)).toHaveText("Lo subrayaste hace dos años, en noviembre, en la segunda mitad del libro.");
  await expect(relato(page)).not.toHaveText(/\d/);
  // Con una sola nota no hay «Otra» que prometer.
  await expect(page.locator("#btn-otra-nota")).toBeHidden();
  await expect(page.locator("#btn-ir-a-nota")).toBeVisible();
});

test("«Otra» saca una distinta, y las flechas van y vienen", async ({ page }) => {
  await sembrar(page, DOS);
  await irANotas(page);
  const primera = await relato(page).textContent();
  await page.locator("#btn-otra-nota").click();
  await expect(relato(page)).not.toHaveText(primera!);
  const segunda = await relato(page).textContent();
  await page.keyboard.press("ArrowLeft");
  await expect(relato(page)).toHaveText(primera!);
  await page.keyboard.press("ArrowRight");
  await expect(relato(page)).toHaveText(segunda!);
});

test("la nota se lee en su página sin mover la lectura, y al salir te espera la misma ficha", async ({ page }) => {
  await sembrar(page, [{ id: "comentada", dias: 200, contenido: "Volver a **esto**" }, { id: "otra", dias: 700, contenido: "Otra idea" }]);
  const antes = await guardadoQuieto(page);
  await irANotas(page);
  const historia = await relato(page).textContent();
  const texto = await page.locator("#encontro-texto").textContent();
  await page.locator("#btn-ir-a-nota").click();
  await expect(page.locator("#progreso")).toContainText("Capítulo 3");
  await expect(page.locator("#globo-contenido")).toHaveText(texto!);
  expect(await guardadoQuieto(page)).toEqual(antes);
  await page.locator("#btn-cerrar-globo").click();
  await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(ficha(page)).toBeVisible();
  await expect(relato(page)).toHaveText(historia!);
  expect(await guardado(page)).toEqual(antes);
  // Fue una visita: la próxima vez la app no se abre dentro de ese libro.
  await page.reload();
  await expect(ficha(page)).toBeVisible();
});

test("si desde la nota se pasa la página, ya se está leyendo", async ({ page }) => {
  await sembrar(page, [{ id: "a", dias: 200, contenido: "Una idea", capituloN: 2 }]);
  await irANotas(page);
  await page.locator("#btn-ir-a-nota").click();
  await expect(page.locator("#globo-contenido")).toHaveText("Una idea");
  await page.locator("#btn-cerrar-globo").click();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await guardado(page)).progreso.capitulo).not.toBe("Capítulo 1");
  await expect(page.locator("#btn-volver-salto")).toBeAttached();
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
});

test("una vez al día asoma una nota entre los libros; se abre o se cierra hasta mañana", async ({ page }) => {
  await sembrar(page, DOS);
  await expect(fichita(page)).toBeVisible();
  const extracto = await page.locator("#sorpresa-extracto").textContent();
  await page.reload();
  await expect(page.locator("#sorpresa-extracto")).toHaveText(extracto!);
  // Al tocarla se llega a esa misma nota.
  await page.locator("#btn-abrir-sorpresa").click();
  await expect(page.getByRole("tab", { name: "Notas" })).toHaveAttribute("aria-selected", "true");
  expect(extracto).toContain(await cita(page).textContent());
  await page.getByRole("tab", { name: "Libros" }).click();
  await expect(fichita(page)).toBeHidden();
  await page.reload();
  await expect(page.locator(".libro-abrir")).toBeVisible();
  await expect(fichita(page)).toBeHidden();
  // Mañana llega la otra.
  await page.clock.setFixedTime(new Date(HOY.getTime() + 86_400_000));
  await page.reload();
  await expect(fichita(page)).toBeVisible();
  await expect(page.locator("#sorpresa-extracto")).not.toHaveText(extracto!);
  await page.getByRole("button", { name: "Hoy no" }).click();
  await expect(fichita(page)).toBeHidden();
  await page.reload();
  await expect(page.locator(".libro-abrir")).toBeVisible();
  await expect(fichita(page)).toBeHidden();
});

test("lo escrito esta semana no asoma como recuerdo", async ({ page }) => {
  await sembrar(page, [{ id: "fresca", dias: 2 }]);
  await expect(page.locator(".libro-abrir")).toBeVisible();
  await irANotas(page);
  await expect(relato(page)).toContainText("hace dos días");
  await page.getByRole("tab", { name: "Libros" }).click();
  await expect(fichita(page)).toBeHidden();
});

test("lo que se vio aquí no viaja a Drive", async ({ page }) => {
  await sembrar(page, DOS);
  const cola = () => page.evaluate(() => new Promise<unknown[]>((resolve, reject) => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction([...bd.result.objectStoreNames]);
      const datos = tx.objectStore("datos").get("notas-vistas");
      const nombres = [...bd.result.objectStoreNames].filter(n => /cola|sync|pendientes/i.test(n));
      const colas = nombres.map(n => tx.objectStore(n).getAll());
      tx.oncomplete = () => { bd.result.close(); resolve([Object.keys(datos.result ?? {}).length, colas.map(c => c.result)]); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  const [, antes] = await cola();
  await irANotas(page);
  await page.locator("#btn-otra-nota").click();
  await expect.poll(async () => (await cola())[0]).toBe(2);
  expect((await cola())[1]).toEqual(antes);
});

test.describe("con el dedo", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  const deslizar = async (page: Page, dx: number) => {
    const caja = (await ficha(page).boundingBox())!;
    const [x, y] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
    const cdp = await page.context().newCDPSession(page);
    const tocar = (type: "touchStart" | "touchMove" | "touchEnd", px?: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: px === undefined ? [] : [{ x: px, y }] });
    await tocar("touchStart", x);
    for (let i = 1; i <= 6; i++) await tocar("touchMove", x + (dx * i) / 6);
    await tocar("touchEnd");
  };

  test("deslizar la ficha saca otra, y deslizar al revés devuelve la anterior", async ({ page }) => {
    await sembrar(page, DOS);
    await irANotas(page);
    const primera = await relato(page).textContent();
    await deslizar(page, -140);
    await expect(relato(page)).not.toHaveText(primera!);
    await deslizar(page, 140);
    await expect(relato(page)).toHaveText(primera!);
  });
});

test("un libro con portada la enseña en la ficha", async ({ page }) => {
  await sembrar(page, [{ id: "a", dias: 90 }]);
  await expect(page.locator("#encontro-portada")).toBeHidden();
  await page.locator("#selector").setInputFiles(conPortada);
  await expect(page.locator("#titulo-libro")).toHaveText("Libro con portada");
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction(["libros", "notas"], "readwrite");
      const libros = tx.objectStore("libros").getAll();
      const notas = tx.objectStore("notas").getAll();
      notas.onsuccess = () => {
        const conPortada = libros.result.find(l => l.portada);
        tx.objectStore("notas").put({ ...notas.result[0], libroId: conPortada.libroId });
      };
      tx.oncomplete = () => { bd.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await irANotas(page);
  await expect(page.locator("#encontro-portada")).toBeVisible();
});
