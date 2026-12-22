// Las notas escritas a mano dentro de la espina: se ve la letra, y no una etiqueta.
import { test, expect, type Page } from "@playwright/test";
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

test("en el pez se ve la letra de cada nota, también al acercar", async ({ page }, info) => {
  await conHojas(page);
  const pez = await espina(page);
  // Sigue habiendo una barra por nota. Las escritas a mano terminan en una gota de tinta.
  await expect(pez.locator(".barra-nota")).toHaveCount(4);
  await expect(pez.locator(".gota")).toHaveCount(4);
  const sola = pez.locator('.fichita[data-saltar="sola"]');
  await expect(sola.getByRole("img", { name: "Escrita a mano" })).toBeVisible();
  await expect(sola).toHaveText("");
  // Un trozo de la hoja con la letra dentro, no la página entera casi vacía.
  const { forma, tinta } = await sola.locator("canvas").evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);
    let tinta = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 110 && data[i + 3] > 200) tinta++;
    return { forma: el.width / el.height, tinta: tinta / (el.width * el.height) };
  });
  expect(forma).toBeGreaterThan(1.4);
  expect(tinta).toBeGreaterThan(0.01);
  const mixta = pez.locator('.fichita[data-saltar="mixta"]');
  await expect(mixta).toHaveText("La paciencia del viejo.");
  // Sin su imagen en este dispositivo, la ficha lo dice con palabras.
  await expect(pez.locator('.fichita[data-saltar="lejos"]')).toHaveText("Escrita a mano");
  await expect(pez.locator(".cabeza canvas")).toBeVisible();
  await expect(pez.locator(".pestana-cap")).toHaveAttribute("title", "Escrita a mano");
  for (const [width, height] of [[390, 844], [844, 390], [1133, 744], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await expect(pez.locator(".pantalla")).toHaveCSS("width", Math.max(width, height) + "px");
    await expect(sola.locator("canvas")).toBeVisible();
    await page.screenshot({ path: info.outputPath("pez-" + width + ".png") });
  }

  // Al acercar se rehace el dibujo, pero la letra es la misma: si se cargara otra vez, parpadearía.
  await sola.locator("canvas").evaluate(el => { el.dataset.prueba = "la misma"; });
  await page.keyboard.press("+");
  await expect.poll(() => pez.locator(".abierto").evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(sola.locator('canvas[data-prueba="la misma"]')).toBeVisible();
  // Con más sitio, la que tiene texto y tinta enseña las dos cosas.
  await expect(async () => {
    await page.keyboard.press("+");
    await expect(mixta.locator("canvas")).toBeVisible({ timeout: 400 });
  }).toPass();
  await expect(mixta).toContainText("La paciencia del viejo.");
  await page.screenshot({ path: info.outputPath("pez-cerca.png") });

  await page.keyboard.press("0");
  await expect.poll(() => pez.locator(".abierto").evaluate(el => el.scrollWidth > el.clientWidth)).toBe(false);
  await sola.click();
  await expect(pez).toBeHidden();
  await expect(page.locator("#globo-nota .paginas-escritas img")).toBeVisible();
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

test("de noche la letra se aclara y la hoja desplegada queda como es", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await conHojas(page);
  await expect(page.locator("html")).toHaveAttribute("data-modo", "oscuro");
  const pez = await espina(page);
  await expect(pez.locator('.fichita[data-saltar="sola"] .a-mano')).toHaveCSS("filter", /invert\(1\)/);
  await expect(pez.locator(".cabeza canvas")).toBeVisible();
  await page.screenshot({ path: info.outputPath("pez-noche.png") });
  await pez.locator(".vertebra-zona").first().click();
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
    await expect(pez.locator(".gota")).toHaveCount(0);
    await escribir(page);
    await volver(page, false);
    await expect(pez.locator(".gota")).toHaveCount(1);
    await expect(pez.locator(".fichita canvas")).toBeVisible();
  });
});
