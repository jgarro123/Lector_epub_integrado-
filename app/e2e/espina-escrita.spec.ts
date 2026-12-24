// Las notas escritas a mano dentro de la espina. En el libro entero, un símbolo dice que las hay y
// dónde viven; al abrir el capítulo se ve la letra, y de un cuaderno, solo la parte de cada nota.
import { test, expect, type Locator, type Page } from "@playwright/test";
import { abrir, cajon, guardado, seleccionar } from "./ayudas-cajon";
import { escribir, simulada, simularLasNotas, TABLET, volver } from "./ayudas-lasnotas";
import type { Nota } from "../src/core/notas";
import type { Escrita } from "../src/core/escritas";

/**
 * Siembra notas del capítulo 1, con sus hojas ya copiadas en el dispositivo:
 * «sola» (subrayado con tinta y sin texto), «mixta» (texto y tinta), «margen», «capitulo», «lejos»
 * (hay tinta, pero su imagen no ha llegado) y la del cuaderno del libro, de dos páginas.
 */
async function conHojas(page: Page) {
  await abrir(page);
  const { libroId } = (await guardado(page)).progreso;
  await page.locator("foliate-view").evaluate(async (el, libroId) => {
    const vista = el as HTMLElement & {
      getSectionFractions(): number[]; getCFI(i: number, r: Range): string; lastLocation: { range: Range };
    };
    const doc = vista.lastLocation.range.startContainer.ownerDocument!;
    const parrafos = Array.from(doc.querySelectorAll("p"));
    const [inicio, fin] = vista.getSectionFractions();
    const fecha = "2026-03-04T15:34:00.000Z";
    const nota = (id: string, tipo: Nota["tipo"], i: number, resto: Partial<Nota> = {}): Nota => {
      const r = doc.createRange();
      const texto = parrafos[i * 2].firstChild!;
      r.setStart(texto, 0);
      r.setEnd(texto, 40);
      const fraccion = inicio + (fin - inicio) * (0.1 + i * 0.16);
      return { id, libroId, tipo, autor: "yo", dispositivoId: "pc", contenido: "", version: 1, schemaVersion: 1,
        creadoEn: fecha, actualizadoEn: fecha, borrado: false, etiquetas: [], enlaces: [],
        ancla: { fraccion, fraccionFin: fraccion + 0.01, cfi: vista.getCFI(0, r), cita: r.toString(), prefijo: "", sufijo: "" }, ...resto };
    };
    const color = "#f2ca52", estilo = "fondo";
    const notas = [
      nota("sola", "subrayado", 0, { color, estilo }),
      nota("mixta", "subrayado", 1, { color: "#85bce2", estilo, contenido: "La paciencia del viejo." }),
      nota("margen", "nota_margen", 2),
      nota("lejos", "subrayado", 3, { color: "#80bd73", estilo }),
      nota("capitulo", "nota_capitulo", 0),
      nota("general-" + libroId, "nota_libro", 0, { ancla: undefined }),
    ];
    const dibujar = async (lineas: string[]) => {
      const lienzo = new OffscreenCanvas(800, 1100);
      const c = lienzo.getContext("2d")!;
      c.fillStyle = "#fdfcf7";
      c.fillRect(0, 0, 800, 1100);
      c.fillStyle = "#c9d8ea";
      for (let y = 90; y < 1100; y += 60) c.fillRect(0, y, 800, 2);
      c.fillStyle = "#1d2a57";
      c.font = '46px "Segoe Script", "Ink Free", cursive';
      lineas.forEach((l, i) => c.fillText(l, 60, 138 + i * 60));
      return lienzo.convertToBlob({ type: "image/webp" });
    };
    const marca = "a1";
    const pagina = (paginaId: string) => ({ paginaId, marca, escrita: true, estado: "activa" as const });
    const base = { libroId, vista: true, estado: "activa" as const };
    const pasaje = (id: string): Escrita => ({ ...base, tipo: "pasaje", notaId: id, cuadernoId: "milector-pasaje-" + id, paginas: [pagina("h-" + id)] });
    const escritas: Escrita[] = [
      pasaje("sola"), pasaje("mixta"), { ...pasaje("margen"), paginas: [pagina("h-margen"), pagina("h-margen-2")] },
      { ...pasaje("lejos"), paginas: [{ ...pagina("h-lejos"), marca: "" }] },
      { ...base, tipo: "capitulo", cfi: notas[4].ancla!.cfi, cuadernoId: "milector-capitulo-1", paginas: [pagina("h-capitulo")] },
      { ...base, tipo: "general", cuadernoId: "milector-general-" + libroId, paginas: [pagina("h-general"), pagina("h-general-2")] },
    ];
    const hojas: Record<string, string[]> = {
      "h-sola": ["Aquí cambia todo:", "ya no espera a nadie,", "pero deja la puerta", "abierta. ¿Por qué?"],
      "h-mixta": ["Como mi abuelo"], "h-margen": ["Volver a esta escena", "cuando termine."],
      // Una hoja llena, de las que no caben en la pantalla del celular.
      "h-margen-2": Array.from({ length: 15 }, (_, i) => i % 3 ? "y seguía pensando en eso" : "Otra cosa más:"),
      "h-capitulo": ["Todo pasa en una", "sola mañana."],
      "h-general": ["Un libro sobre", "aprender a esperar."], "h-general-2": ["Leerlo otra vez."],
    };
    const imagenes = await Promise.all(Object.entries(hojas).map(async ([id, l]) => [id, await dibujar(l)] as const));
    await new Promise<void>((listo, fallo) => {
      const bd = indexedDB.open("mi-lector");
      bd.onsuccess = () => {
        const tx = bd.result.transaction(["notas", "datos"], "readwrite");
        for (const n of notas) tx.objectStore("notas").put(n);
        for (const e of escritas) tx.objectStore("datos").put(e, "escrita:" + e.cuadernoId);
        for (const [id, imagen] of imagenes) tx.objectStore("datos").put(imagen, "hoja-escrita:" + id);
        tx.oncomplete = () => { bd.result.close(); listo(); };
        tx.onabort = () => fallo(tx.error);
      };
    });
  }, libroId);
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
}

async function espina(page: Page) {
  await cajon(page);
  await page.locator("#btn-espina").click();
  await expect(page.locator("#espina .pez")).toBeVisible();
  return page.locator("#espina");
}

test("en el pez, un símbolo dice que hay algo a mano; lo tecleado enseña su texto", async ({ page }, info) => {
  await conHojas(page);
  const pez = await espina(page);
  // Sigue habiendo una barra por nota. Las escritas a mano llevan su símbolo en la punta, también
  // «lejos», cuya imagen no ha llegado a este dispositivo.
  await expect(pez.locator(".barra-nota")).toHaveCount(4);
  await expect(pez.locator(".simbolo")).toHaveCount(4);
  await expect(pez.locator(".gota")).toHaveCount(0); // hay sitio para todos
  const simbolo = (id: string) => pez.locator(`.simbolo[data-saltar="${id}"]`);
  for (const id of ["sola", "mixta", "margen", "lejos"]) {
    await expect(simbolo(id)).toHaveAttribute("aria-label", /^Nota suelta, escrita a mano: «Párrafo \d/);
  }
  const sola = simbolo("sola");
  // La ficha es para lo tecleado: lo que solo está a mano no lleva ninguna.
  await expect(pez.locator(".fichita")).toHaveCount(1);
  const mixta = pez.locator('.fichita[data-saltar="mixta"]');
  await expect(mixta).toHaveText("La paciencia del viejo.");
  await expect(pez.locator(".cabeza").getByRole("img", { name: "Nota del libro, escrita a mano" })).toBeVisible();
  await expect(pez.locator(".pestana-cap")).toHaveAttribute("aria-label", "Nota del capítulo, escrita a mano");
  await expect(pez.locator("canvas")).toHaveCount(0); // ningún recorte de la hoja
  for (const [width, height] of [[390, 844], [844, 390], [1133, 744], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await expect(pez.locator(".pantalla")).toHaveCSS("width", Math.max(width, height) + "px");
    // Cada uno se toca en su sitio: ninguno queda tapado por otro ni por una ficha. En vertical hay que
    // esperar a que se vaya el letrero de girar el teléfono.
    for (const id of ["sola", "mixta", "margen", "lejos"]) {
      await expect.poll(() => simbolo(id).evaluate(el => {
        const r = el.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(".simbolo") === el;
      })).toBe(true);
    }
    await page.screenshot({ path: info.outputPath("pez-" + width + ".png") });
  }

  await page.keyboard.press("+");
  await expect.poll(() => pez.locator(".abierto").evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await page.keyboard.press("0");
  await expect.poll(() => pez.locator(".abierto").evaluate(el => el.scrollWidth > el.clientWidth)).toBe(false);
  await sola.click();
  await expect(pez).toBeHidden();
  await expect(page.locator("#globo-nota .paginas-escritas img")).toBeVisible();
});

/** Una hoja de cuaderno: cada línea es letra, o la etiqueta de una entrada. La altura, de 0 a 1. */
type Linea = { y: number; texto: string; entrada?: string };
/**
 * Siembra pasajes anotados a mano en los dos cuadernos:
 * - «uno» (capítulo 1) en el cuaderno del capítulo; «dos» (capítulo 1) y «tres» (capítulo 2), en el del libro;
 * - «sin-pasaje», del cuaderno del libro, cuyo subrayado se borró, y «blanca», que solo tiene la etiqueta.
 */
async function conCuadernos(page: Page) {
  await abrir(page);
  const { libroId } = (await guardado(page)).progreso;
  const hojas: Record<string, Linea[]> = {
    capitulo: [{ y: 0.12, texto: "Del capítulo entero" }, { y: 0.4, texto: "cita", entrada: "e-uno" }, { y: 0.52, texto: "Es de la primera" }],
    libro1: [{ y: 0.1, texto: "cita", entrada: "e-dos" }, { y: 0.22, texto: "Es de la segunda" },
      { y: 0.6, texto: "cita", entrada: "e-tres" }, { y: 0.72, texto: "Es de la tercera" }],
    libro2: [{ y: 0.12, texto: "y sigue aquí" }, { y: 0.5, texto: "cita", entrada: "sin-pasaje" }, { y: 0.62, texto: "De nadie" },
      { y: 0.85, texto: "cita", entrada: "blanca" }],
  };
  await page.locator("foliate-view").evaluate(async (el, { libroId, hojas }) => {
    const vista = el as HTMLElement & { getSectionFractions(): number[]; getCFI(i: number, r?: Range): string; lastLocation: { range: Range } };
    const doc = vista.lastLocation.range.startContainer.ownerDocument!;
    const limites = vista.getSectionFractions();
    const fecha = "2026-03-04T15:34:00.000Z";
    const nota = (id: string, tipo: Nota["tipo"], cap: number, i: number, resto: Partial<Nota> = {}): Nota => {
      const r = doc.createRange(), texto = doc.querySelectorAll("p")[i].firstChild!;
      r.setStart(texto, 0);
      r.setEnd(texto, 30);
      const fraccion = limites[cap] + (limites[cap + 1] - limites[cap]) * (0.1 + i * 0.3);
      return { id, libroId, tipo, autor: "yo", dispositivoId: "pc", contenido: "", version: 1, schemaVersion: 1,
        creadoEn: fecha, actualizadoEn: fecha, borrado: false, etiquetas: [], enlaces: [],
        ancla: { fraccion, fraccionFin: fraccion + 0.01, cfi: vista.getCFI(cap, r), cita: r.toString(), prefijo: "", sufijo: "" }, ...resto };
    };
    const color = { color: "#f2ca52", estilo: "fondo" as const };
    const cfi = vista.getCFI(0);
    const pasajes = [nota("uno", "subrayado", 0, 0, color), nota("dos", "subrayado", 0, 1, color), nota("tres", "subrayado", 1, 0, color),
      nota("borrado", "subrayado", 2, 0, { ...color, borrado: true }), nota("en-blanco", "subrayado", 2, 1, color)];
    const entrada = (id: string, de: Nota, resto: Partial<Nota> = {}): Nota =>
      ({ ...de, id, tipo: "nota_libro", enlaces: [de.id], borrado: false, color: undefined, estilo: undefined, ...resto });
    const notas = [...pasajes, entrada("e-uno", pasajes[0], { capituloCfi: cfi, capitulo: "Capítulo 1" }), entrada("e-dos", pasajes[1]),
      entrada("e-tres", pasajes[2]), entrada("sin-pasaje", pasajes[3]), entrada("blanca", pasajes[4])];
    const pagina = (paginaId: string) => ({ paginaId, marca: "a1", escrita: true, estado: "activa" as const,
      enlaces: hojas[paginaId].flatMap(({ y, entrada }) => entrada ? [{ enlaceId: entrada, izquierda: 0.1, arriba: y, ancho: 0.5, alto: 0.05 }] : []) });
    const base = { libroId, vista: true, estado: "activa" as const };
    const escritas: Escrita[] = [
      { ...base, tipo: "capitulo", cfi, cuadernoId: "milector-capitulo-1", paginas: [pagina("capitulo")] },
      { ...base, tipo: "general", cuadernoId: "milector-general-" + libroId, paginas: [pagina("libro1"), pagina("libro2")] },
    ];
    const imagenes = await Promise.all(Object.entries(hojas).map(async ([id, lineas]) => {
      const lienzo = new OffscreenCanvas(800, 1100);
      const c = lienzo.getContext("2d")!;
      c.fillStyle = "#fdfcf7";
      c.fillRect(0, 0, 800, 1100);
      for (const { y, texto, entrada } of lineas) {
        // La etiqueta es una mancha roja: si se colara en un recorte, se vería.
        c.fillStyle = entrada ? "#c00000" : "#1d2a57";
        c.font = '46px "Segoe Script", cursive';
        if (entrada) c.fillRect(80, y * 1100, 400, 55);
        else c.fillText(texto, 60, y * 1100);
      }
      return [id, await lienzo.convertToBlob({ type: "image/webp" })] as const;
    }));
    await new Promise<void>((listo, fallo) => {
      const bd = indexedDB.open("mi-lector");
      bd.onsuccess = () => {
        const tx = bd.result.transaction(["notas", "datos"], "readwrite");
        for (const n of notas) tx.objectStore("notas").put(n);
        for (const e of escritas) tx.objectStore("datos").put(e, "escrita:" + e.cuadernoId);
        for (const [id, imagen] of imagenes) tx.objectStore("datos").put(imagen, "hoja-escrita:" + id);
        tx.oncomplete = () => { bd.result.close(); listo(); };
        tx.onabort = () => fallo(tx.error);
      };
    });
  }, { libroId, hojas });
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
}

/** Cuánta letra y cuánta etiqueta hay en un recorte, y su forma. */
const mirar = (lienzo: Locator) => lienzo.evaluate((el: HTMLCanvasElement) => {
  const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);
  let letra = 0, etiqueta = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    if (data[i] > 150 && data[i + 1] < 80) etiqueta++;
    else if (data[i] < 110) letra++;
  }
  return { letra: letra > 100, etiqueta: etiqueta > 0 };
});

test("cada nota de un cuaderno se ve en su pasaje: el símbolo en el libro y su parte de la hoja en el capítulo", async ({ page }, info) => {
  await conCuadernos(page);
  const pez = await espina(page);
  const simbolo = (id: string) => pez.locator(`.simbolo[data-saltar="${id}"]`);
  await expect(simbolo("uno")).toHaveAttribute("aria-label", /^Nota del capítulo, escrita a mano: «Párrafo 1/);
  for (const id of ["dos", "tres", "sin-pasaje"]) await expect(simbolo(id)).toHaveAttribute("aria-label", /^Nota del libro, escrita a mano/);
  await page.screenshot({ path: info.outputPath("pez-cuadernos.png") });

  await pez.locator(".vertebra-zona").first().click();
  for (const id of ["uno", "dos"]) {
    const lienzo = pez.locator(`[data-ficha="${id}"] canvas`);
    await expect(lienzo).toHaveCount(1);
    expect(await mirar(lienzo)).toEqual({ letra: true, etiqueta: false });
  }
  await page.screenshot({ path: info.outputPath("capitulo-cuadernos.png") });

  // La tercera empieza en una página y termina en la siguiente: desplegada se lee entera.
  await pez.getByRole("button", { name: "Capítulo siguiente" }).click();
  await expect(pez.locator('[data-ficha="tres"] canvas')).toHaveCount(1);
  await pez.locator('[data-ficha="tres"]').click();
  await expect(pez.locator(".desplegada canvas")).toHaveCount(2);
  for (const lienzo of await pez.locator(".desplegada canvas").all()) expect(await mirar(lienzo)).toEqual({ letra: true, etiqueta: false });
  await pez.locator(".cerrar").click();

  // Sin subrayado conserva su lugar. Y donde solo está la etiqueta queda la cita, sin inventar letra.
  await pez.getByRole("button", { name: "Capítulo siguiente" }).click();
  await expect(pez.locator('[data-ficha="sin-pasaje"]')).toContainText("Cuaderno del libro");
  await expect(pez.locator('[data-ficha="sin-pasaje"] canvas')).toHaveCount(1);
  const blanca = pez.locator('[data-ficha="en-blanco"]');
  await expect(blanca).toContainText("Párrafo 2");
  await expect(blanca.locator("canvas")).toHaveCount(0);
  await expect(blanca.locator(".a-mano")).toBeHidden();
  await pez.locator('[data-modo-cap="leer"]').click();
  await expect(pez.locator(".leer .entrada canvas")).toHaveCount(1);
  await pez.locator('.leer [data-saltar="sin-pasaje"]').click();
  await expect(page.locator("#hoja-cuaderno")).toBeVisible();
});

/** Cambia la forma de un enlace en lo que este dispositivo tiene guardado. La imagen queda igual. */
async function enCuadro(page: Page, entrada: string) {
  await page.evaluate(entrada => new Promise<void>(listo => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction("datos", "readwrite");
      const cursor = tx.objectStore("datos").openCursor(IDBKeyRange.bound("escrita:", "escrita:\uffff"));
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return;
        for (const l of (c.value as Escrita).paginas.flatMap(p => p.enlaces ?? [])) if (l.enlaceId === entrada) l.forma = "cuadro";
        c.update(c.value);
        c.continue();
      };
      tx.oncomplete = () => { bd.result.close(); listo(); };
    };
  }), entrada);
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
}

test("un cuadrito enseña lo que lo rodea y no parte la nota donde está puesto", async ({ page }, info) => {
  await conCuadernos(page);
  await enCuadro(page, "e-tres");
  const pez = await espina(page);
  await expect(pez.locator('.simbolo[data-saltar="tres"]')).toHaveAttribute("aria-label", /^Nota del libro, escrita a mano/);
  await pez.locator(".vertebra-zona").first().click();
  // «dos» recupera lo que había debajo de «tres», y sigue en la otra página.
  await pez.locator('[data-ficha="dos"]').click();
  await expect(pez.locator(".desplegada canvas")).toHaveCount(2);
  expect(await mirar(pez.locator(".desplegada canvas").first())).toEqual({ letra: true, etiqueta: true });
  await pez.locator(".cerrar").click();

  await pez.getByRole("button", { name: "Capítulo siguiente" }).click();
  const ficha = pez.locator('[data-ficha="tres"]');
  await expect(ficha.locator("canvas")).toHaveCount(1);
  expect(await mirar(ficha.locator("canvas"))).toEqual({ letra: true, etiqueta: true });
  await page.screenshot({ path: info.outputPath("cuadrito.png") });
  // Desplegada es el mismo trozo, y no la nota entera.
  await ficha.click();
  await expect(pez.locator(".desplegada canvas")).toHaveCount(1);
  const forma = await pez.locator(".desplegada canvas").evaluate((el: HTMLCanvasElement) => el.height / el.width);
  expect(forma).toBeCloseTo(0.85, 1);
  await pez.locator(".cerrar").click();
  await pez.locator('[data-modo-cap="leer"]').click();
  await expect(pez.locator(".leer .entrada canvas")).toHaveCount(1);
});

test("en el capítulo, la ficha enseña la letra y al desplegarla la hoja", async ({ page }, info) => {
  await conHojas(page);
  const pez = await espina(page);
  await pez.locator(".vertebra-zona").first().click();
  const ficha = pez.locator('[data-ficha="sola"]');
  await expect(ficha.locator("canvas")).toBeVisible();
  for (const [width, height] of [[844, 390], [1133, 744], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await expect(pez.locator(".pantalla")).toHaveCSS("width", width + "px");
    await expect(pez.locator("[data-ficha] canvas")).toHaveCount(4);
    // La letra cuenta en el alto de cada ficha: ninguna tapa a otra.
    const cruces = await pez.locator("[data-ficha]").evaluateAll(els => {
      const limites = els.map(el => el.getBoundingClientRect());
      return limites.flatMap((r, i) => limites.slice(i + 1).filter(s =>
        r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top));
    });
    expect(cruces).toEqual([]);
    await page.screenshot({ path: info.outputPath("capitulo-" + width + ".png") });
    await ficha.click();
    const hoja = pez.locator(".desplegada .corte-hoja canvas");
    await expect(hoja).toBeVisible();
    await expect(pez.locator(".ir")).toBeInViewport();
    await page.screenshot({ path: info.outputPath("hoja-" + width + ".png") });
    await pez.locator(".cerrar").click();
    await expect(hoja).toHaveCount(0);
    await expect(ficha.locator(".corte-ficha canvas")).toBeVisible();
  }

  // Una nota de dos páginas las enseña todas, con las acciones siempre a mano.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(pez.locator(".pantalla")).toHaveCSS("width", "844px");
  await pez.locator('[data-ficha="margen"]').click();
  await expect(pez.getByRole("img", { name: "Escrita a mano, página 2 de 2" })).toBeAttached();
  await expect(pez.locator(".ir")).toBeInViewport();
  await page.screenshot({ path: info.outputPath("hoja-larga.png") });
  await pez.locator(".cerrar").click();

  await page.setViewportSize({ width: 1366, height: 768 });
  await pez.locator('[data-modo-cap="leer"]').click();
  await expect(pez.locator(".leer canvas")).toHaveCount(5);
  await expect(pez.locator(".leer .del-cap canvas")).toBeVisible();
  await page.screenshot({ path: info.outputPath("leer.png") });
});

test("si un pasaje está escrito en dos sitios, cada símbolo abre el suyo", async ({ page }) => {
  await conCuadernos(page);
  // «uno» ya tiene nota en el cuaderno del capítulo. Ahora también una hoja suelta.
  await page.evaluate(() => new Promise<void>(listo => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction(["notas", "datos"], "readwrite");
      const nota = tx.objectStore("notas").get("uno");
      nota.onsuccess = () => tx.objectStore("datos").put({
        cuadernoId: "milector-pasaje-uno", tipo: "pasaje", notaId: "uno", libroId: nota.result.libroId, vista: true, estado: "activa",
        paginas: [{ paginaId: "suelta", marca: "a1", escrita: true, estado: "activa" }],
      }, "escrita:milector-pasaje-uno");
      tx.oncomplete = () => { bd.result.close(); listo(); };
    };
  }));
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  const pez = await espina(page);
  const lugares = () => pez.locator('.simbolo[data-saltar="uno"]').evaluateAll(els => els.map(el => (el as HTMLElement).dataset.mano));
  expect(await lugares()).toEqual(["suelta", "capitulo"]);
  for (const lugar of ["capitulo", "suelta"]) {
    await pez.locator(`.simbolo[data-saltar="uno"][data-mano="${lugar}"]`).click();
    await expect(page.locator(`#destinos-nota [data-destino="${lugar}"]`)).toHaveAttribute("aria-pressed", "true");
    await page.locator("#btn-cerrar-globo").click(); // se vuelve al cajón, de donde se vino
    await page.locator("#btn-espina").click();
    await expect(pez.locator(".pez")).toBeVisible();
  }
});

test("de noche la letra se aclara y la hoja desplegada queda como es", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await conHojas(page);
  await expect(page.locator("html")).toHaveAttribute("data-modo", "oscuro");
  const pez = await espina(page);
  await page.screenshot({ path: info.outputPath("pez-noche.png") });
  await pez.locator(".vertebra-zona").first().click();
  await expect(pez.locator('[data-ficha="sola"] canvas')).toHaveCSS("filter", /invert\(1\)/);
  await pez.locator('[data-ficha="sola"]').click();
  await expect(pez.locator(".desplegada canvas")).toHaveCSS("filter", "none");
  await page.screenshot({ path: info.outputPath("hoja-noche.png") });
});

test.describe("en la tablet", () => {
  test.use(TABLET);
  test("lo que se acaba de escribir aparece sin salir de la espina", async ({ page }) => {
    test.setTimeout(60_000);
    await simularLasNotas(page);
    await abrir(page);
    await seleccionar(page);
    await page.locator("#btn-nota-seleccion").click();
    await page.locator("#globo-nota .btn-lapiz").click();
    await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
    await page.locator("#btn-cerrar-globo").click();
    const pez = await espina(page);
    await expect(pez.locator(".barra-nota")).toHaveCount(1);
    await expect(pez.locator(".simbolo")).toHaveCount(0);
    await escribir(page);
    await volver(page, false);
    await expect(pez.getByRole("button", { name: "Nota suelta, escrita a mano" })).toBeVisible();
  });
});
