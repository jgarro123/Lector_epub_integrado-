// Pruebas de extremo a extremo de las notas, entrega 2.1: subrayar, ver, escribir, cambiar y borrar.
import { expect, test, type Frame, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRUEBA = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "prueba.epub");

async function abrirLibro(page: Page) {
  await page.route("https://api.github.com/**", (r) => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(PRUEBA);
  await expect(page.locator("#progreso")).toContainText("%");
}

// El libro se dibuja dentro de un iframe (uno por capítulo): buscamos el del capítulo 1.
async function capitulo(page: Page): Promise<Frame> {
  await expect
    .poll(async () => {
      for (const f of page.frames()) {
        if (await f.locator("h1", { hasText: "Capítulo 1" }).count().catch(() => 0)) return f.url();
      }
      return "";
    })
    .not.toBe("");
  for (const f of page.frames()) {
    if (await f.locator("h1", { hasText: "Capítulo 1" }).count().catch(() => 0)) return f;
  }
  throw new Error("No encontré el capítulo 1");
}

// Selecciona por programa las palabras «El mar estaba en calma» del primer párrafo,
// como si se arrastraran las manijas con el dedo.
async function seleccionar(frame: Frame) {
  await frame.evaluate(() => {
    const p = document.querySelector("p")!;
    const texto = p.firstChild as Text;
    const inicio = texto.data.indexOf("El mar estaba en calma");
    const rango = document.createRange();
    rango.setStart(texto, inicio);
    rango.setEnd(texto, inicio + "El mar estaba en calma".length);
    const seleccion = document.getSelection()!;
    seleccion.removeAllRanges();
    seleccion.addRange(rango);
  });
}

// Toca la marca: un clic justo en mitad de las palabras subrayadas, dentro del capítulo.
// (Se lanza el clic desde el propio documento porque, con la paginación, Playwright calcula
// mal el desplazamiento del iframe y el clic real caía unos píxeles por debajo del texto.)
async function tocarMarca(frame: Frame) {
  await frame.evaluate(() => {
    const texto = document.querySelector("p")!.firstChild as Text;
    const inicio = texto.data.indexOf("El mar estaba en calma");
    const rango = document.createRange();
    rango.setStart(texto, inicio + 3);
    rango.setEnd(texto, inicio + 6);
    const r = rango.getBoundingClientRect();
    const punto = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true };
    document.elementFromPoint(punto.clientX, punto.clientY)!.dispatchEvent(new MouseEvent("click", punto));
  });
}

async function contarNotas(page: Page): Promise<{ vivas: number; total: number }> {
  return page.evaluate(
    () =>
      new Promise((resolver) => {
        const peticion = indexedDB.open("mi-lector");
        peticion.onsuccess = () => {
          const todas = peticion.result.transaction("notas").objectStore("notas").getAll();
          todas.onsuccess = () => {
            const notas = todas.result as { borrado: boolean }[];
            resolver({ vivas: notas.filter((n) => !n.borrado).length, total: notas.length });
          };
        };
      }),
  );
}

test("subrayar con un color, tocar la marca, escribir la nota y que siga ahí al recargar", async ({ page }) => {
  await abrirLibro(page);
  const frame = await capitulo(page);

  // 1. Seleccionar muestra la barra con los 5 colores y los 3 estilos.
  await seleccionar(frame);
  await expect(page.locator("#barra-seleccion")).toBeVisible();
  await expect(page.locator("#colores-seleccion .color-paleta")).toHaveCount(5);
  await expect(page.locator("#estilos-seleccion .estilo-marca")).toHaveCount(3);

  // 2. Tocar un color subraya y esconde la barra.
  await page.locator("#colores-seleccion .color-paleta").first().click();
  await expect(page.locator("#barra-seleccion")).toBeHidden();
  expect(await contarNotas(page)).toEqual({ vivas: 1, total: 1 });

  // 3. Tocar la marca abre su globo con la cita.
  await tocarMarca(frame);
  await expect(page.locator("#globo-nota")).toBeVisible();
  await expect(page.locator("#globo-cita")).toHaveText("El mar estaba en calma");

  // 4. Sin nota todavía, el globo abre el editor directamente. Se escribe y se guarda SOLA
  //    tras una pausa (no hay botón «Guardar»).
  await expect(page.locator("#editor-nota")).toBeVisible();
  await expect(page.locator("#btn-guardar-nota")).toHaveCount(0);
  await page.locator("#editor-nota").fill("Un comienzo **tranquilo**");
  await expect(page.locator("#globo-nota")).toHaveAttribute("data-estado", "guardada");

  // Al volver a abrirla, se ve con formato; tocar el texto la vuelve editable.
  await page.locator("#btn-cerrar-globo").click();
  await tocarMarca(frame);
  await expect(page.locator("#globo-contenido strong")).toHaveText("tranquilo");
  await page.locator("#globo-contenido").click();
  await expect(page.locator("#editor-nota")).toHaveValue("Un comienzo **tranquilo**");

  // Cerrar enseguida, sin esperar la pausa, también guarda.
  await page.locator("#editor-nota").fill("Un comienzo **tranquilo**, y la marea baja");
  await page.locator("#btn-cerrar-globo").click();
  await tocarMarca(frame);
  await expect(page.locator("#globo-contenido")).toContainText("la marea baja");

  // 5. Al recargar, el libro se reabre con su marca y su nota.
  await page.reload();
  await expect(page.locator("#progreso")).toContainText("%");
  await tocarMarca(await capitulo(page));
  await expect(page.locator("#globo-contenido")).toContainText("Un comienzo tranquilo, y la marea baja");
});

test("vaciar la nota la deja como subrayado sin nota, y volver a la biblioteca guarda", async ({ page }) => {
  await abrirLibro(page);
  const frame = await capitulo(page);
  await seleccionar(frame);
  await page.locator("#btn-nota-seleccion").click();
  await page.locator("#editor-nota").fill("Algo que luego borro");
  await page.locator("#btn-biblioteca").click(); // salir del libro con la nota a medio escribir
  await page.locator("#lista-libros .libro-abrir").first().click();
  await expect(page.locator("#progreso")).toContainText("%");

  const capituloOtraVez = await capitulo(page);
  await tocarMarca(capituloOtraVez);
  await expect(page.locator("#globo-contenido")).toHaveText("Algo que luego borro");
  await page.locator("#globo-contenido").click();
  await page.locator("#editor-nota").fill("");
  await page.locator("#btn-cerrar-globo").click();

  // El subrayado sigue (una nota viva), pero sin texto: el globo abre el editor vacío.
  expect(await contarNotas(page)).toEqual({ vivas: 1, total: 1 });
  await tocarMarca(capituloOtraVez);
  await expect(page.locator("#editor-nota")).toHaveValue("");
});

test("«Nota» subraya y abre el editor; el estilo elegido se aplica; borrar pide dos toques", async ({ page }) => {
  await abrirLibro(page);
  const frame = await capitulo(page);

  await seleccionar(frame);
  await page.locator('#estilos-seleccion [data-estilo="ondulado"]').click();
  await expect(page.locator('#estilos-seleccion [data-estilo="ondulado"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#btn-nota-seleccion").click();

  // Se abre el globo ya con el editor listo.
  await expect(page.locator("#globo-nota")).toBeVisible();
  await expect(page.locator("#editor-nota")).toBeVisible();
  await expect(page.locator('#estilos-globo [data-estilo="ondulado"]')).toHaveAttribute("aria-pressed", "true");

  // Cambiar el estilo desde el globo.
  await page.locator('#estilos-globo [data-estilo="linea"]').click();
  await expect(page.locator('#estilos-globo [data-estilo="linea"]')).toHaveAttribute("aria-pressed", "true");

  // Borrar: el primer toque arma, el segundo borra (borrado lógico).
  await page.locator("#btn-borrar-nota").click();
  await expect(page.locator("#btn-borrar-nota")).toHaveText("¿Borrar? Toca otra vez");
  await page.locator("#btn-borrar-nota").click();
  await expect(page.locator("#globo-nota")).toBeHidden();
  expect(await contarNotas(page)).toEqual({ vivas: 0, total: 1 });
});

test("escribir en la nota no pasa de página", async ({ page }) => {
  await abrirLibro(page);
  const frame = await capitulo(page);
  await seleccionar(frame);
  await page.locator("#btn-nota-seleccion").click();
  await expect(page.locator("#editor-nota")).toBeFocused();

  // Las fuentes del libro pueden terminar de cargar tarde: al llegar, el libro se vuelve a
  // paginar y el porcentaje cambia sin que nadie pase página. Esperamos a que todo se asiente.
  await frame.evaluate(() => document.fonts.ready);
  await page.evaluate(() => document.fonts.ready);
  let antes = "";
  await expect
    .poll(async () => {
      const ahora = (await page.locator("#progreso").textContent()) ?? "";
      const estable = ahora === antes;
      antes = ahora;
      return estable;
    }, { intervals: [600] })
    .toBe(true);

  await page.locator("#editor-nota").press("Space");
  await page.locator("#editor-nota").press("ArrowRight");
  await page.locator("#editor-nota").press("PageDown");
  await page.waitForTimeout(600);
  await expect(page.locator("#progreso")).toHaveText(antes);
});
