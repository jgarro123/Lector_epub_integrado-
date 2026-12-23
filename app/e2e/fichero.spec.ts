// «Todas tus notas»: el fichero de todos los libros, bajo la nota que te encuentra.
import { expect, test, type Page } from "@playwright/test";
import type { Escrita } from "../src/core/escritas";
import type { Libro } from "../src/core/modelo";
import { abrir, guardadoQuieto } from "./ayudas-cajon";
import { sembrar, type Sembrada } from "./ayudas-sembrar";
import { mostrarBarras } from "./barras";

const entrada = (page: Page) => page.locator("#btn-todas-las-notas");
const fichero = (page: Page) => page.locator("#fichero-notas");
const fichas = (page: Page) => page.locator(".ficha-nota");
const ficha = (page: Page, id: string) => page.locator(`.ficha-nota[data-nota-id="${id}"]`);
const ids = (page: Page) => fichas(page).evaluateAll(els => els.map(el => (el as HTMLElement).dataset.notaId));

async function abrirFichero(page: Page) {
  await page.getByRole("tab", { name: "Notas" }).click();
  await entrada(page).click();
  await expect(fichero(page)).toBeVisible();
}

/** Escribe en la base de datos, como si ya estuviera ahí al abrir la app. */
const guardarEnBD = (page: Page, cambios: { libro?: Partial<Libro>; notas?: { id: string; libroId: string }[]; escritas?: string[] }) =>
  page.evaluate(async ({ libro, notas = [], escritas = [] }) => {
    const lienzo = new OffscreenCanvas(400, 550);
    const c = lienzo.getContext("2d")!;
    c.fillStyle = "#fdfcf7";
    c.fillRect(0, 0, 400, 550);
    c.fillStyle = "#1d2a57";
    for (let y = 40; y < 200; y += 40) c.fillRect(30, y, 260, 5);
    const imagen = await lienzo.convertToBlob({ type: "image/webp" });
    await new Promise<void>((listo, fallo) => {
      const bd = indexedDB.open("mi-lector");
      bd.onsuccess = () => {
        const tx = bd.result.transaction(["libros", "notas", "datos"], "readwrite");
        const libros = tx.objectStore("libros").getAll();
        libros.onsuccess = () => {
          const [este] = libros.result;
          if (libro) tx.objectStore("libros").put({ ...este, ...libro });
          for (const { id, libroId } of notas) {
            const nota = tx.objectStore("notas").get(id);
            nota.onsuccess = () => tx.objectStore("notas").put({ ...nota.result, libroId });
          }
          for (const id of escritas) {
            const escrita: Escrita = {
              cuadernoId: "milector-pasaje-" + id, tipo: "pasaje", libroId: este.libroId, notaId: id, vista: true, estado: "activa",
              paginas: [{ paginaId: "hoja", marca: "a1", escrita: true, estado: "activa" }],
            };
            tx.objectStore("datos").put(escrita, "escrita:" + escrita.cuadernoId);
          }
          tx.objectStore("datos").put(imagen, "hoja-escrita:hoja");
        };
        tx.oncomplete = () => { bd.result.close(); listo(); };
        tx.onabort = () => fallo(tx.error);
      };
    });
  }, cambios);

test("sin notas no se ofrece el fichero", async ({ page }) => {
  await abrir(page);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await page.getByRole("tab", { name: "Notas" }).click();
  await expect(page.locator("#sin-notas")).toBeVisible();
  await expect(entrada(page)).toBeHidden();
});

test("la nota que te encuentra va primero, y se vuelve a ella con «‹», con Esc o al cambiar de pestaña", async ({ page }) => {
  await sembrar(page, [{ id: "una", dias: 40 }, { id: "otra", dias: 400 }]);
  await page.getByRole("tab", { name: "Notas" }).click();
  const encuentro = page.locator("#nota-te-encontro");
  await expect(encuentro).toBeVisible();
  await expect(fichero(page)).toBeHidden();
  const volver = [
    () => page.locator("#btn-volver-encuentro").click(),
    () => page.keyboard.press("Escape"),
    async () => {
      await page.getByRole("tab", { name: "Libros" }).click();
      await page.getByRole("tab", { name: "Notas" }).click();
    },
  ];
  for (const vuelta of volver) {
    await entrada(page).click();
    await expect(fichas(page)).toHaveCount(2);
    await expect(encuentro).toBeHidden();
    await vuelta();
    await expect(encuentro).toBeVisible();
    await expect(fichero(page)).toBeHidden();
  }
});

test("está todo lo marcado, de lo más reciente a lo más antiguo", async ({ page }) => {
  await sembrar(page, [
    { id: "marcador", dias: 500, tipo: "marcador", capitulo: "Capítulo 3", color: undefined },
    { id: "subrayado", dias: 0 },
    { id: "margen", dias: 1, tipo: "nota_margen", color: undefined, contenido: "Una **idea** al margen" },
    // Una entrada del cuaderno puede llevar el pasaje del que salió, o no tener ninguno.
    { id: "enlazada", dias: 60, tipo: "nota_libro", color: undefined, contenido: "Con su pasaje", enlaces: ["subrayado"], capitulo: "Capítulo 3" },
    { id: "suelta", dias: 61, tipo: "nota_libro", color: undefined, contenido: "Sin pasaje", ancla: undefined, enlaces: [] },
    { id: "capitulo", dias: 62, tipo: "nota_capitulo", color: undefined, capitulo: "Capítulo 3", contenido: "Del capítulo" },
    { id: "borrada", dias: 3, borrado: true },
  ]);
  await abrirFichero(page);
  await expect.poll(() => ids(page)).toEqual(["subrayado", "margen", "enlazada", "suelta", "capitulo", "marcador"]);
  await expect(page.locator("#lista-fichero h3")).toHaveText(["Hoy", "Ayer", "Octubre", "Agosto de 2025"]);
  // Un subrayado solo es una nota completa: su cita y su libro, sin rótulo ni hueco.
  await expect(ficha(page, "subrayado").locator("q")).toContainText("Párrafo 1 del capítulo 3");
  await expect(ficha(page, "subrayado").locator("cite")).toHaveText("Libro de prueba");
  await expect(ficha(page, "subrayado").locator("small, .ficha-voz")).toHaveCount(0);
  await expect(ficha(page, "margen").locator(".ficha-texto")).toHaveText("Una idea al margen");
  await expect(ficha(page, "enlazada").locator("q")).toContainText("Párrafo 1 del capítulo 3");
  await expect(ficha(page, "enlazada").locator(".ficha-texto")).toHaveText("Con su pasaje");
  await expect(ficha(page, "suelta").locator("q")).toHaveCount(0);
  await expect(ficha(page, "marcador").locator("small")).toHaveText("Marcador · Capítulo 3");
});

test("se busca en todos los libros y se filtra por libro y por tipo", async ({ page }) => {
  await sembrar(page, [
    { id: "faro", dias: 5, contenido: "La brújula del árbol" }, { id: "prueba", dias: 9, contenido: "La brújula otra vez" },
    { id: "sola", dias: 12 }, { id: "marcador", dias: 15, tipo: "marcador", color: undefined },
  ]);
  await guardarEnBD(page, { libro: { libroId: "f".repeat(64), titulo: "El faro" }, notas: [{ id: "faro", libroId: "f".repeat(64) }] });
  await abrirFichero(page);
  await expect(fichas(page)).toHaveCount(4);
  const buscar = page.locator("#buscar-fichero");
  await buscar.fill("BRUJULA");
  await expect.poll(() => ids(page)).toEqual(["faro", "prueba"]);
  // Las palabras pueden estar en la nota y en el libro.
  await buscar.fill("faro brujula");
  await expect.poll(() => ids(page)).toEqual(["faro"]);
  await buscar.fill("nada de esto");
  await expect(page.locator("#fichero-sin-resultados")).toBeVisible();
  // El primer Esc borra lo buscado y no cierra el fichero.
  await buscar.press("Escape");
  await expect(buscar).toHaveValue("");
  await expect(fichas(page)).toHaveCount(4);

  const filtrar = page.locator("#btn-filtrar-fichero");
  await filtrar.click();
  await page.locator("#filtro-libro").selectOption({ label: "Libro de prueba" });
  await expect.poll(() => ids(page)).toEqual(["prueba", "sola", "marcador"]);
  await page.locator('#tipos-fichero [data-tipo="notas"]').click();
  await page.locator('#tipos-fichero [data-tipo="marcadores"]').click();
  await expect.poll(() => ids(page)).toEqual(["prueba", "marcador"]);
  // Con el panel cerrado se sigue sabiendo que hay filtros puestos.
  await filtrar.click();
  await expect(page.locator("#filtros-fichero")).toBeHidden();
  await expect(filtrar).toHaveClass(/con-filtros/);
});

test("las notas de un libro quitado del dispositivo no se dan por perdidas", async ({ page }) => {
  await sembrar(page, [{ id: "aqui", dias: 5 }, { id: "ausente", dias: 6 }]);
  const aviso = page.locator("#fichero-libros-ausentes");
  await abrirFichero(page);
  await expect(fichas(page)).toHaveCount(2);
  await expect(aviso).toBeHidden();
  await guardarEnBD(page, { notas: [{ id: "ausente", libroId: "a".repeat(64) }] });
  await page.getByRole("tab", { name: "Libros" }).click();
  await abrirFichero(page);
  await expect.poll(() => ids(page)).toEqual(["aqui"]);
  await expect(aviso).toBeVisible();
  await expect(aviso).not.toHaveText(/\d/);
  // Aunque no quede ninguna ficha: es justo cuando más parecería que se borraron.
  await guardarEnBD(page, { notas: [{ id: "aqui", libroId: "a".repeat(64) }] });
  await page.getByRole("tab", { name: "Libros" }).click();
  await abrirFichero(page);
  await expect(fichas(page)).toHaveCount(0);
  await expect(aviso).toBeVisible();
  await expect(page.locator("#fichero-sin-resultados")).toBeHidden();
});

test("tocar una ficha es una visita: no mueve la lectura, y al volver todo sigue igual", async ({ page }) => {
  const notas: Sembrada[] = Array.from({ length: 30 }, (_, i) => ({ id: "n" + i, dias: 2 + i, capituloN: 1 + i % 3, contenido: "Idea " + i }));
  await sembrar(page, notas);
  const antes = await guardadoQuieto(page);
  await abrirFichero(page);
  await page.locator("#buscar-fichero").fill("idea");
  const elegida = ficha(page, "n17");
  const altura = () => elegida.evaluate(el => el.getBoundingClientRect().top);
  // Se mide en el instante del toque. Antes no sirve: si el clic no entra a la primera, Playwright
  // vuelve a desplazar la lista y deja la ficha pegada a un borde.
  await elegida.evaluate(el => el.addEventListener("click", () => {
    document.body.dataset.alTocar = String(el.getBoundingClientRect().top);
  }, { capture: true }));
  await elegida.click();
  const estaba = Number(await page.locator("body").getAttribute("data-al-tocar"));
  await expect(page.locator("#globo-contenido")).toHaveText("Idea 17");
  await expect(page.locator("#progreso")).toContainText("Capítulo 3");
  expect(await guardadoQuieto(page)).toEqual(antes);

  await page.locator("#btn-cerrar-globo").click();
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(fichero(page)).toBeVisible();
  await expect(page.locator("#buscar-fichero")).toHaveValue("idea");
  await expect.poll(async () => Math.abs(await altura() - estaba)).toBeLessThan(3);
  expect(await guardadoQuieto(page)).toEqual(antes);
});

test("lo escrito a mano se ve con su letra, y la de las fichas lejanas espera", async ({ page }) => {
  const notas: Sembrada[] = Array.from({ length: 40 }, (_, i) => ({ id: "n" + i, dias: 2 + i }));
  await sembrar(page, notas);
  await guardarEnBD(page, { escritas: ["n0", "n39"] });
  await page.reload(); // las hojas se leen al abrir la app
  await expect(page.locator(".libro-abrir")).toBeVisible();
  await abrirFichero(page);
  await expect(ficha(page, "n0").locator("canvas")).toBeVisible();
  await expect(ficha(page, "n39").locator(".letra-fichero")).toHaveText("Escrita a mano");
  await expect(ficha(page, "n39").locator("canvas")).toHaveCount(0);
  await ficha(page, "n39").scrollIntoViewIfNeeded();
  await expect(ficha(page, "n39").locator("canvas")).toBeVisible();
  // La que se alejó suelta su dibujo, pero su ficha no encoge: la lista no da un salto.
  await expect(ficha(page, "n0").locator("canvas")).toHaveCount(0);
  expect(await ficha(page, "n0").locator(".letra-fichero").evaluate(el => (el as HTMLElement).offsetHeight)).toBeGreaterThan(30);
});

test("con cientos de notas dibuja primero unas pocas y las demás al bajar", async ({ page }) => {
  await sembrar(page, Array.from({ length: 300 }, (_, i) => ({ id: "n" + i, dias: 2 + i })));
  await abrirFichero(page);
  await expect(ficha(page, "n0")).toBeVisible();
  expect(await fichas(page).count()).toBeLessThan(150);
  await expect.poll(async () => {
    await fichero(page).evaluate(el => { el.scrollTop = el.scrollHeight; });
    return fichas(page).count();
  }).toBe(300);
  // Las tandas continúan el mes en que iba la anterior: ningún rótulo se repite.
  const meses = await page.locator("#lista-fichero h3").allTextContents();
  expect(new Set(meses).size).toBe(meses.length);
  // La búsqueda mira también lo que no se ha dibujado.
  await page.locator("#buscar-fichero").fill("parrafo 1");
  await expect(ficha(page, "n0")).toBeVisible();
});
