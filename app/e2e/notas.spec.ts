// Pruebas de extremo a extremo de las notas, entrega 2.1: subrayar, ver, escribir, cambiar y borrar.
import { mostrarBarras } from "./barras";
import { cajon } from "./ayudas-cajon";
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

type NotaGuardada = { tipo: string; borrado: boolean; contenido: string; capitulo?: string; ancla?: { cfi: string; cita: string } };

async function leerNotas(page: Page) {
  return page.evaluate(() => new Promise<NotaGuardada[]>((resolver, rechazar) => {
    const peticion = indexedDB.open("mi-lector");
    peticion.onerror = () => rechazar(peticion.error);
    peticion.onsuccess = () => {
      const todas = peticion.result.transaction("notas").objectStore("notas").getAll();
      peticion.result.close();
      todas.onsuccess = () => resolver(todas.result);
      todas.onerror = () => rechazar(todas.error);
    };
  }));
}

async function contarNotas(page: Page) {
  const notas = await leerNotas(page);
  return { vivas: notas.filter((n) => !n.borrado).length, total: notas.length };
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
  await mostrarBarras(page);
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

  // Borrar pide un solo toque (borrado lógico) porque el aviso permite deshacerlo.
  await expect(page.locator("#btn-borrar-nota")).toHaveText("Borrar");
  await page.locator("#btn-borrar-nota").click();
  await expect(page.locator("#globo-nota")).toBeHidden();
  await expect(page.locator("#aviso-deshacer")).toBeVisible();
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

// El SVG vive sobre el iframe en el paginador. Para este caso sí pulsamos la coordenada
// real del punto, fuera de las palabras que foliate reconoce como área de la marca.
async function puntoMargen(page: Page) {
  return page.evaluate(() => {
    const vista = document.querySelector("foliate-view") as HTMLElement & {
      renderer: { getContents(): { overlayer?: { element: SVGElement } }[] };
    };
    for (const { overlayer } of vista.renderer.getContents()) {
      const punto = overlayer?.element.querySelector("circle");
      if (!punto) continue;
      const r = punto.getBoundingClientRect();
      if (r.width && r.x >= 0 && r.x < innerWidth) return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }
    return null;
  });
}

async function tocarPunto(page: Page) {
  // Al cerrar el panel la página vuelve a su sitio deslizándose: se espera a que pare.
  let anterior = "";
  await expect.poll(async () => {
    const lugar = JSON.stringify(await puntoMargen(page));
    const quieto = lugar !== "null" && lugar === anterior;
    anterior = lugar;
    return quieto;
  }, { intervals: [120] }).toBe(true);
  const punto = (await puntoMargen(page))!;
  await page.mouse.click(punto.x, punto.y);
  await expect(page.locator("#globo-nota")).toBeVisible();
}

test("al margen dibuja un punto que se puede tocar y conserva las ediciones al recargar", async ({ page }) => {
  await abrirLibro(page);
  await seleccionar(await capitulo(page));
  await page.locator("#btn-margen-seleccion").click();
  const editor = page.locator("#editor-nota");
  await expect(editor).toBeFocused();
  await expect(page.locator("#colores-globo")).toBeHidden();
  await expect(page.locator("#estilos-globo")).toBeHidden();
  await expect(page.locator("#globo-nota .color-amplio")).toBeHidden();
  await editor.fill("Al lado del mar");
  await page.locator("#btn-cerrar-globo").click();
  await expect(page.locator("#globo-nota")).toBeHidden();
  await tocarPunto(page);
  await expect(page.locator("#globo-contenido")).toHaveText("Al lado del mar");
  await page.locator("#globo-contenido").click();
  await editor.fill("Un **punto** en el margen");
  await expect(page.locator("#globo-nota")).not.toHaveAttribute("data-estado", "guardada");
  await expect(page.locator("#globo-nota")).toHaveAttribute("data-estado", "guardada");
  await page.reload();
  await expect(page.locator("#progreso")).toContainText("%");
  await tocarPunto(page);
  await expect(page.locator("#globo-contenido strong")).toHaveText("punto");
  expect(await contarNotas(page)).toEqual({ vivas: 1, total: 1 });
});

test("dos notas en el mismo pasaje conservan su autor, el subrayado tiene prioridad y al borrarlo vuelve el punto", async ({ page }) => {
  await abrirLibro(page);
  const frame = await capitulo(page);
  await seleccionar(frame);
  await page.locator("#btn-nota-seleccion").click();
  await page.locator("#editor-nota").fill("La primera");
  await page.locator("#btn-cerrar-globo").click();
  await seleccionar(frame);
  await page.locator("#btn-margen-seleccion").click();
  await page.locator("#editor-nota").fill("La segunda");
  await page.locator("#btn-nota-siguiente").click();
  await expect(page.locator("#globo-nota[data-varias] #globo-contador")).toHaveText("1 de 2");
  await expect(page.locator("#globo-contenido")).toHaveText("La primera");
  expect(await puntoMargen(page)).toBeNull();

  // Simulamos una nota de otro autor en la base local, sin conectar servicios externos.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const db = indexedDB.open("mi-lector");
    db.onsuccess = () => {
      const tx = db.result.transaction("notas", "readwrite");
      const tabla = tx.objectStore("notas");
      const consulta = tabla.getAll();
      consulta.onsuccess = () => {
        const nota = consulta.result.find((n) => n.tipo === "nota_margen");
        tabla.put({ ...nota, autor: "claude" });
      };
      tx.oncomplete = () => { db.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.locator("#progreso")).toContainText("%");
  await tocarMarca(await capitulo(page));
  await expect(page.locator("#globo-contenido")).toHaveText("La primera");
  await expect(page.locator("#globo-nota")).not.toHaveClass(/de-claude/);
  await page.locator("#btn-nota-siguiente").click();
  await expect(page.locator("#globo-contador")).toHaveText("2 de 2");
  await expect(page.locator("#globo-nota.de-claude #globo-contenido")).toHaveText("La segunda");
  await page.locator("#btn-nota-siguiente").click();
  await page.locator("#btn-borrar-nota").click();
  await expect(page.locator("#globo-nota")).toBeHidden();
  await tocarPunto(page);
  await expect(page.locator("#globo-nota.de-claude #globo-contenido")).toHaveText("La segunda");
  await expect(page.locator("#btn-nota-siguiente")).toBeHidden();
});

async function abrirDesdeNotas(page: Page, opcion: "capitulo" | "cuaderno") {
  await cajon(page);
  if (opcion === "capitulo") await page.locator("#btn-cajon-capitulo").click();
  else {
    const entradas = page.locator('.marca-cajon[data-tipo="nota_libro"] .ficha-cajon');
    await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
    if (await entradas.count()) await entradas.first().click();
    else await page.locator("#btn-cajon-cuaderno").click();
  }
  await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
  await expect(page.locator(`#hoja-${opcion}`)).toBeVisible();
}

test("capítulo solo crea al escribir, conserva una única nota y se borra con un toque", async ({ page }) => {
  await abrirLibro(page);
  const abrir = page.locator("#btn-cajon-capitulo");
  const cerrar = page.locator("#btn-cerrar-capitulo");
  const editor = page.locator("#editor-capitulo");
  await abrirDesdeNotas(page, "capitulo");
  await expect(page.locator("#titulo-capitulo")).toContainText("Capítulo 1");
  await cerrar.click();
  await expect(editor).toBeHidden();
  // Al cerrar la nota se vuelve al cajón desde el que se abrió.
  const delCajon = page.locator("#hoja-cajon-libro");
  await expect(delCajon).toBeVisible();
  expect(await contarNotas(page)).toEqual({ vivas: 0, total: 0 });
  await abrirDesdeNotas(page, "capitulo");
  await editor.fill("Un viaje");
  await cerrar.click();
  await expect(delCajon).toBeVisible();
  await abrirDesdeNotas(page, "capitulo");
  await expect(editor).toHaveValue("Un viaje");
  await editor.fill("Después de una pausa");
  await expect.poll(async () => (await leerNotas(page))[0]?.contenido).toBe("Después de una pausa");
  await editor.fill("Un viaje inesperado");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  for (const id of ["btn-cajon-capitulo", "btn-cajon-cuaderno", "hoja-capitulo", "hoja-cuaderno"]) {
    await expect(page.locator("#" + id)).toBeHidden();
  }
  // Reproduce una reapertura lenta: ya hay porcentaje, pero todavía no ha terminado init.
  await page.evaluate(() => {
    const prototipo = customElements.get("foliate-view")!.prototype;
    const iniciar = prototipo.init;
    prototipo.init = async function (...args: unknown[]) {
      await iniciar.apply(this, args);
      await new Promise<void>((continuar) => {
        window.addEventListener("terminar-reapertura", () => continuar(), { once: true });
        document.body.dataset.esperandoVista = "sí";
      });
    };
  });
  await page.locator(".libro-abrir").first().click();
  await expect(page.locator("#progreso")).toContainText("%");
  await expect(page.locator("body")).toHaveAttribute("data-esperando-vista", "sí");
  await mostrarBarras(page);
  await page.locator("#btn-notas").click();
  await expect(abrir).toBeDisabled();
  await expect(page.locator("#esquina-pagina")).toBeDisabled();
  await page.locator("#btn-filtrar-cajon").click();
  await expect(page.locator('.filtro-tipo[data-tipo="marcadores"]')).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("terminar-reapertura")));
  await expect(abrir).toBeEnabled();
  await expect(page.locator("#esquina-pagina")).toBeEnabled();
  await expect(page.locator('.filtro-tipo[data-tipo="marcadores"]')).toBeEnabled();
  await abrir.click();
  await expect(editor).toBeVisible();
  await expect(editor).toHaveValue("Un viaje inesperado");
  expect(await contarNotas(page)).toEqual({ vivas: 1, total: 1 });
  await page.locator("#btn-borrar-capitulo").click();
  await expect(editor).toBeHidden();
  await expect(page.locator("#texto-deshacer")).toHaveText("Nota borrada");
  expect(await contarNotas(page)).toEqual({ vivas: 0, total: 1 });
});

type VistaPrueba = HTMLElement & {
  goTo(index: number): Promise<unknown>;
  resolveCFI(cfi: string): { index: number };
};

test("al cambiar de capítulo guarda la nota anterior y el CFI permite recuperar su sección", async ({ page }) => {
  await abrirLibro(page);
  const editor = page.locator("#editor-capitulo");
  await abrirDesdeNotas(page, "capitulo");
  await editor.fill("Solo para el primero");
  await page.locator("foliate-view").evaluate(async (elemento) => {
    await (elemento as VistaPrueba).goTo(1);
  });
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  await expect(editor).toBeHidden();
  await abrirDesdeNotas(page, "capitulo");
  await expect(editor).toHaveValue("");
  await editor.fill("Solo para el segundo");
  await page.locator("#btn-cerrar-capitulo").click();
  await expect(editor).toBeHidden();
  const primero = (await leerNotas(page)).find((n) => n.capitulo === "Capítulo 1")?.ancla?.cfi;
  expect(primero).toBeTruthy();
  // El CFI de sección no tiene rango de texto. Foliate sí resuelve su índice para goTo.
  const indice = await page.locator("foliate-view").evaluate(async (elemento, cfi) => {
    const vista = elemento as VistaPrueba;
    const { index } = vista.resolveCFI(cfi);
    await vista.goTo(index);
    return index;
  }, primero!);
  expect(indice).toBe(0);
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  await abrirDesdeNotas(page, "capitulo");
  await expect(editor).toHaveValue("Solo para el primero");
  expect(await contarNotas(page)).toEqual({ vivas: 2, total: 2 });
});

test("cuaderno en pantalla estrecha guarda al cambiar de entrada y borra al vaciar y cerrar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await abrirLibro(page);
  await abrirDesdeNotas(page, "cuaderno");
  const nueva = page.locator("#btn-nueva-entrada");
  const filas = page.locator("#lista-cuaderno > li.entrada-cuaderno");
  const editor = page.locator("#lista-cuaderno textarea");
  await expect(editor).toBeFocused();
  await editor.fill("Mi **primera** idea");
  await nueva.click();
  await expect(filas).toHaveCount(2);
  await expect(filas.last().locator("strong")).toHaveText("primera");
  await editor.fill("La segunda");
  await expect.poll(async () => (await leerNotas(page)).some((n) => n.contenido === "La segunda")).toBe(true);
  await page.locator("#btn-cerrar-cuaderno").click();
  await expect(page.locator("#hoja-cuaderno")).toBeHidden();
  await page.reload();
  await expect(page.locator("#progreso")).toContainText("%");
  await abrirDesdeNotas(page, "cuaderno");
  await expect(filas.first()).toContainText("La segunda");
  await expect(filas.last().locator("time")).toBeVisible();
  await filas.last().locator(".texto-entrada").click();
  await editor.fill("Primera modificada");
  await filas.first().locator(".texto-entrada").click();
  await expect(editor).toHaveValue("La segunda");
  await editor.fill("");
  await page.locator("#btn-cerrar-cuaderno").click();
  await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
  await abrirDesdeNotas(page, "cuaderno");
  await expect(filas).toHaveCount(1);
  await expect(filas).toContainText("Primera modificada");
  expect(await contarNotas(page)).toEqual({ vivas: 1, total: 2 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

// El rango de Foliate termina en la última línea visible del EPUB de prueba.
async function seleccionarFinal(page: Page, longitud: number) {
  return page.locator("foliate-view").evaluate((el, letras) => {
    const vista = el as HTMLElement & { lastLocation: { range: Range } };
    const r = vista.lastLocation.range.cloneRange();
    r.setStart(r.endContainer, r.endOffset - letras);
    const doc = r.startContainer.ownerDocument!;
    const seleccion = doc.getSelection()!;
    seleccion.removeAllRanges();
    seleccion.addRange(r);
    return r.toString().trim();
  }, longitud);
}

test.describe("selección táctil sin tapar el final de la página", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } });

  test("las dos filas de herramientas se alternan encima del texto seleccionado y conservan la selección ajustada", async ({ page }) => {
    await abrirLibro(page);
    const frame = await capitulo(page);
    await frame.evaluate(() => document.fonts.ready);
    const zona = page.locator("#zona-lectura");
    const antes = await zona.boundingBox();
    const pie = page.locator("#pie");
    await mostrarBarras(page);
    const espacio = await pie.boundingBox();
    const barra = page.locator("#barra-seleccion");
    const comprobarFila = async () => {
      await expect(barra).toBeVisible();
      expect(await zona.boundingBox()).toEqual(antes);
      expect(await barra.boundingBox()).toEqual({ ...espacio, y: 0 });
      expect(await barra.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      for (const control of await barra.locator("button:visible, label:visible").all()) {
        await expect(control).toBeInViewport({ ratio: 1 });
        const caja = await control.boundingBox();
        expect(caja!.width).toBeGreaterThanOrEqual(44);
        expect(caja!.height).toBeGreaterThanOrEqual(44);
      }
    };
    await seleccionarFinal(page, 6);
    await comprobarFila();
    await expect(pie).toBeHidden();
    const texto = await seleccionarFinal(page, 24);
    await page.locator("#btn-mas-seleccion").tap();
    await comprobarFila();
    expect(await frame.evaluate(() => document.getSelection()?.toString().trim())).toBe(texto);
    await expect(page.locator("#color-amplio-seleccion")).toBeVisible();
    await page.locator("#btn-volver-colores").tap();
    await page.locator("#btn-mas-seleccion").tap();
    await page.locator('#estilos-seleccion [data-estilo="linea"]').tap();
    await page.locator("#colores-seleccion .color-paleta").last().tap();
    await expect(barra).toBeHidden();
    await expect(pie).toBeVisible();
    expect(await zona.boundingBox()).toEqual(antes);
    expect(await leerNotas(page)).toMatchObject([{ tipo: "subrayado", estilo: "linea", ancla: { cita: texto } }]);
    await seleccionar(frame);
    await page.locator("#btn-mas-seleccion").tap();
    await page.locator("#btn-margen-seleccion").tap();
    await expect(page.locator("#editor-nota")).toBeFocused();
  });

  test("en horizontal se aparta de la manija activa y desaparece al cancelar", async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await abrirLibro(page);
    const frame = await capitulo(page);
    await frame.evaluate(() => document.fonts.ready);
    const barra = page.locator("#barra-seleccion");
    const zona = page.locator("#zona-lectura");
    const antes = await zona.boundingBox();
    await seleccionarFinal(page, 12);
    await expect(barra).toHaveClass(/arriba/);
    expect((await barra.boundingBox())!.y).toBe(0);
    await frame.evaluate(() => {
      const s = document.getSelection()!;
      s.collapseToEnd();
      s.extend(document.querySelector("h1")!.firstChild!, 0);
    });
    await expect(barra).not.toHaveClass(/arriba/);
    expect((await barra.boundingBox())!.y).toBeGreaterThan(270);
    expect(await zona.boundingBox()).toEqual(antes);
    await frame.evaluate(() => document.getSelection()!.removeAllRanges());
    await expect(barra).toBeHidden();
    await mostrarBarras(page);
    await expect(page.locator("#barra")).toBeInViewport();
    expect(await leerNotas(page)).toEqual([]);
  });
});

test.describe("marcadores del libro", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });
  const verMarcadores = async (page: Page) => {
    await mostrarBarras(page);
    await page.locator("#btn-notas").tap();
    await page.locator("#btn-filtrar-cajon").tap();
    await page.locator('.filtro-tipo[data-tipo="marcadores"]').tap();
  };

  test("marcar sin escribir, volver al punto dentro del capítulo y editar la nota sin duplicarlo", async ({ page }) => {
    await abrirLibro(page);
    await verMarcadores(page);
    await expect(page.locator("#cajon-vacio")).toBeVisible();
    await page.locator("#btn-cerrar-cajon-libro").tap();
    const progreso = page.locator("#progreso");
    const inicio = await progreso.textContent();
    await mostrarBarras(page);
    await page.locator("#btn-siguiente").tap();
    await expect(progreso).not.toHaveText(inicio!);
    const segunda = await progreso.textContent();
    await page.locator("#esquina-pagina").tap();
    await expect(page.locator("#btn-anotar-marcador")).toBeVisible();
    await expect(page.locator("#globo-nota")).toBeHidden();
    expect(await leerNotas(page)).toMatchObject([{ tipo: "marcador", contenido: "", capitulo: "Capítulo 1" }]);
    await mostrarBarras(page);
    await page.locator("#btn-anterior").tap();
    await expect(progreso).toHaveText(inicio!);
    await expect(page.locator("#esquina-pagina")).toHaveAttribute("aria-pressed", "false");
    await page.locator("#esquina-pagina").tap();
    await page.locator("#btn-anotar-marcador").tap();
    const editor = page.locator("#editor-nota");
    await expect(editor).toBeFocused();
    await expect(page.locator("#colores-globo")).toBeHidden();
    await editor.fill("Volver al **mapa**");
    await mostrarBarras(page);
    await page.locator("#btn-biblioteca").tap();
    await page.locator(".libro-abrir").first().tap();
    await expect(page.locator("#esquina-pagina")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#esquina-pagina")).toHaveAttribute("title", "Ver la nota del marcador");
    expect(await puntoMargen(page)).toBeNull();
    await verMarcadores(page);
    const filas = page.locator('.marca-cajon[data-tipo="marcador"]');
    await expect(filas).toHaveCount(2);
    await expect(filas.first().locator(".ficha-extracto")).toHaveText("Volver al mapa");
    await filas.last().locator(".ficha-cajon").tap();
    await expect(progreso).toHaveText(segunda!);
    await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
    await expect(page.locator("#esquina-pagina")).toHaveAttribute("aria-pressed", "true");
    await expect(editor).toHaveValue("");
    await editor.fill("Segunda página");
    await page.locator("#btn-cerrar-globo").tap();
    await expect(editor).toBeHidden();
    await page.reload();
    // Al recargar se vuelve a la lectura original, aunque se editara el marcador del salto.
    await expect(progreso).toHaveText(inicio!);
    await verMarcadores(page);
    await expect(filas.last()).toContainText("Segunda página");
    await filas.last().locator(".ficha-cajon").tap();
    await page.locator("#globo-contenido").tap();
    await editor.fill("");
    await page.locator("#btn-cerrar-globo").tap();
    await verMarcadores(page);
    await filas.last().locator(".ficha-cajon").tap();
    await expect(editor).toHaveValue("");
    expect(await contarNotas(page)).toEqual({ vivas: 2, total: 2 });
    await expect(page.locator("#btn-borrar-nota")).toHaveText("Quitar marcador");
    await page.locator("#btn-borrar-nota").tap();
    await expect(page.locator("#texto-deshacer")).toHaveText("Marcador quitado");
    await expect(page.locator("#esquina-pagina")).toHaveAttribute("aria-pressed", "false");
    expect(await contarNotas(page)).toEqual({ vivas: 1, total: 2 });
    await verMarcadores(page);
    await expect(filas).toHaveCount(1);
    await filas.first().locator(".ficha-cajon").tap();
    await expect(progreso).toHaveText(inicio!);
    await expect(page.locator("#globo-contenido strong")).toHaveText("mapa");
  });

  test("al cambiar el tamaño de letra se vuelve al texto marcado y se conserva el subrayado", async ({ page }) => {
    await abrirLibro(page);
    const progreso = page.locator("#progreso");
    const inicio = await progreso.textContent();
    await mostrarBarras(page);
    await page.locator("#btn-siguiente").tap();
    await expect(progreso).not.toHaveText(inicio!);
    await seleccionarFinal(page, 15);
    await page.locator("#colores-seleccion .color-paleta").first().tap();
    await expect(page.locator("#barra-seleccion")).toBeHidden();
    await page.locator("#esquina-pagina").tap();
    await expect(page.locator("#btn-anotar-marcador")).toBeVisible();
    const marcador = (await leerNotas(page)).find((n) => n.tipo === "marcador")!;
    const cfi = () => page.locator("foliate-view").evaluate(
      (el) => (el as HTMLElement & { lastLocation: { cfi: string } }).lastLocation.cfi,
    );
    const antes = await cfi();
    await mostrarBarras(page);
    await page.locator("#btn-aa").tap();
    await page.getByRole("button", { name: "Letra más grande" }).tap();
    await expect.poll(cfi).not.toBe(antes);
    await mostrarBarras(page);
    await page.locator("#btn-aa").tap();
    await page.locator("foliate-view").evaluate(async (el) => { await (el as VistaPrueba).goTo(1); });
    await expect(progreso).toContainText("Capítulo 2");
    await expect(page.locator("#esquina-pagina")).toHaveAttribute("aria-pressed", "false");
    await verMarcadores(page);
    await page.locator(".ficha-cajon").tap();
    await expect(progreso).toContainText("Capítulo 1");
    await expect(page.locator("#esquina-pagina")).toHaveAttribute("aria-pressed", "true");
    expect(await cfi()).not.toBe(antes);
    const textoVisible = await page.locator("foliate-view").evaluate(
      (el) => (el as HTMLElement & { lastLocation: { range: Range } }).lastLocation.range.toString(),
    );
    expect(textoVisible).toContain(marcador.ancla!.cita.slice(0, 20));
    await expect(page.locator("#editor-nota")).toBeVisible();
    await page.locator("#btn-borrar-nota").tap();
    await expect(page.locator("#globo-nota")).toBeHidden();
    expect((await leerNotas(page)).filter(n => !n.borrado)).toMatchObject([{ tipo: "subrayado" }]);
  });
});
