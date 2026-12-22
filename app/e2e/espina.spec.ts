import { test, expect, type Page } from "@playwright/test";
import { abrir, cajon, guardado, guardadoQuieto, irACapitulo, paginaLimpia, seleccionar } from "./ayudas-cajon";
import type { Nota } from "../src/core/notas";

async function espina(page: Page) {
  await cajon(page);
  await page.locator("#btn-espina").click();
  await expect(page.locator("#espina .pez")).toBeVisible();
}

test("del pez a la ficha y al pasaje sin perder el punto de lectura", async ({ page }) => {
  test.setTimeout(60000);
  await abrir(page);
  await seleccionar(page);
  await page.locator("#colores-seleccion button").last().click();
  await expect(page.locator(".regla-marca")).toHaveCount(1);
  await irACapitulo(page, 2);
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await page.locator("#editor-nota").fill("El árbol y la **brújula**");
  await page.locator("#btn-cerrar-globo").click();
  await expect(page.locator('.regla-marca[data-con-nota="true"]')).toHaveCount(1);
  await irACapitulo(page, 1);
  await page.locator("#esquina-pagina").click();
  await expect(page.locator(".regla-marca")).toHaveCount(3);
  await cajon(page);
  await page.locator("#btn-cajon-cuaderno").click();
  await page.locator("#lista-cuaderno textarea").fill("Lo que queda del viaje");
  await page.locator("#btn-cerrar-cuaderno").click();
  await expect(page.locator("#hoja-cuaderno")).toBeHidden();


  const antes = await guardadoQuieto(page);
  await espina(page);
  const pez = page.locator("#espina");
  await expect(pez.locator(".cabeza")).toContainText("Lo que queda del viaje");
  await expect(pez.locator(".aleta")).toHaveCount(2);
  await expect(pez.locator(".cinta")).toHaveCount(1);
  await expect(pez.locator(".aqui")).toHaveText("Estás aquí");
  await expect(pez.locator(".titulo")).toHaveText("Libro de prueba");
  await pez.locator(".vertebra-zona").first().click();
  await expect(pez.locator(".tramo")).toHaveCount(1);
  await expect(pez.locator(".subrayado .q")).toContainText("Párrafo 1");
  await expect(pez.locator(".subrayado .n")).toHaveCount(0);
  await expect(pez.locator(".marcador")).toContainText("Esquina doblada");
  await pez.locator(".mini").click();
  await pez.locator(".vertebra-zona").nth(1).click();
  await expect(pez.locator(".tramo")).toHaveCount(1);
  const ficha = pez.locator(".subrayado");
  await expect(ficha).toContainText("árbol y la brújula");
  await ficha.click();
  await expect(pez.locator(".desplegada")).toBeVisible();
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  await pez.locator(".ir").click();
  await expect(pez).toBeHidden();
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  await expect(page.locator("#globo-contenido strong")).toHaveText("brújula");
  expect(await guardado(page)).toEqual(antes);
  await page.locator("#btn-volver-salto").click();
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  expect(await guardado(page)).toEqual(antes);
  await espina(page);
  await pez.locator(".vertebra-zona").nth(1).click();
  await pez.locator('[data-modo-cap="leer"]').click();
  await expect(pez.locator(".leer h2")).toContainText("Capítulo 2");
  await expect(pez.locator(".entrada .pag")).toHaveText("1");
  await expect(pez.locator(".entrada")).toContainText("árbol y la brújula");
  await pez.locator(".entrada").click();
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  expect(await guardado(page)).toEqual(antes);
});

test("gira el libro sin marcas y conserva la búsqueda del cajón", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page);
  await cajon(page);
  await page.locator("#buscar-cajon").fill("interesante");
  await page.locator("#btn-espina").click();
  const pez = page.locator("#espina");
  await expect(pez.locator(".girar")).toContainText("Gira el teléfono");
  await expect(pez.locator(".pantalla")).toHaveCSS("transform", "matrix(0, 1, -1, 0, 390, 0)");
  await expect(pez.locator(".vacio-msg")).toContainText("La espina crece");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(pez.locator(".girar")).toBeHidden();
  await expect(pez.locator(".pantalla")).toHaveCSS("transform", "none");
  await pez.locator(".interruptor .volver-cajon").click();
  await expect(page.locator("#buscar-cajon")).toHaveValue("interesante");
  await page.locator("#btn-espina").click();
  await pez.locator(".cabeza").click();
  await expect(page.locator("#cuaderno-vacio")).toBeVisible();
});

// Las posiciones pertenecen al segundo capítulo del EPUB de prueba. Varias
// marcas comparten la misma página para ejercer las aletas y las pistas.
async function libroDenso(page: Page, cantidad: number) {
  await abrir(page);
  await irACapitulo(page, 2);
  const { progreso } = await guardado(page);
  await page.locator("foliate-view").evaluate(async (el, { libroId, cantidad }) => {
    const vista = el as HTMLElement & {
      getSectionFractions(): number[];
      getCFI(index: number, rango: Range): string;
      lastLocation: { range: Range };
    };
    const doc = vista.lastLocation.range.startContainer.ownerDocument!;
    const parrafos = Array.from(doc.querySelectorAll("p"));
    const [, inicio, fin] = vista.getSectionFractions();
    const cita = "Al amanecer el viento empujaba la puerta del viejo molino. " +
      "La plaza seguía vacía y las ventanas tenían el brillo de una noche que apenas se retiraba. ".repeat(4) +
      "Al fondo del camino se dibujaba la montaña.";
    const fecha = "2026-03-04T15:34:00.000Z";
    const notas: Nota[] = [];
    for (let i = 0; i < cantidad; i++) {
      const r = doc.createRange();
      const texto = parrafos[Math.floor(i * parrafos.length / cantidad)].firstChild!;
      r.setStart(texto, i % 20);
      r.setEnd(texto, 41 + i % 20);
      const f = inicio + (fin - inicio) * Math.floor(i / 3) * 2.9 / cantidad;
      notas.push({
        id: "n" + i, libroId, tipo: "subrayado", autor: "yo", dispositivoId: "pc",
        estilo: (["fondo", "linea", "ondulado"] as const)[i % 3],
        color: ["#f2ca52", "#80bd73", "#85bce2", "#f19486"][i % 4],
        ancla: { fraccion: f, fraccionFin: Math.min(1, f + 0.012), cfi: vista.getCFI(1, r), cita, prefijo: "", sufijo: "" },
        contenido: i % 2 ? "Volver a la frase del molino." : "",
        version: 1, schemaVersion: 1, creadoEn: fecha, actualizadoEn: fecha, borrado: false, etiquetas: [], enlaces: [],
      });
    }
    const adicional = (tipo: Nota["tipo"], contenido: string) =>
      notas.push({ ...notas[0], id: tipo, tipo, contenido, estilo: undefined, color: undefined,
        ancla: tipo === "nota_libro" ? undefined : notas[0].ancla });
    adicional("nota_capitulo", "La imagen del amanecer da sentido al último párrafo.");
    adicional("nota_margen", "La casa y la espera.");
    adicional("nota_libro", "La memoria de los lugares.");
    adicional("marcador", "Retomar aquí");
    await new Promise<void>((resolve, reject) => {
      const bd = indexedDB.open("mi-lector");
      bd.onsuccess = () => {
        const tx = bd.result.transaction("notas", "readwrite");
        for (const n of notas) tx.objectStore("notas").put(n);
        tx.oncomplete = () => { bd.result.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { libroId: progreso.libroId, cantidad });
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
}

test("fichas largas en los dos ejes sin superposición en celular, tablet y PC", async ({ page }, info) => {
  test.setTimeout(60000);
  await libroDenso(page, 40);
  await espina(page);
  const pez = page.locator("#espina");
  for (const [width, height] of [[844, 390], [1133, 744], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await expect(pez.locator(".pantalla")).toHaveCSS("width", width + "px");
    await expect(pez.locator(".aleta")).toHaveCount(40);
    await expect(pez.locator(".apilada")).toHaveText("más notas");
    await expect(pez.locator(".pestana-cap")).toBeVisible();
    await page.screenshot({ path: info.outputPath("pez-" + width + ".png") });
    await pez.locator(".apilada").click();
    await expect(pez.locator(".tramo")).toHaveCount(40);
    const fichas = pez.locator("[data-ficha]");
    await expect(fichas).toHaveCount(43);
    await expect(pez.locator(".hilo")).toHaveCount(42);
    await expect(pez.locator(".salto-texto")).toHaveCount(40);
    const cruces = await fichas.evaluateAll(els => {
      const limites = els.map(el => el.getBoundingClientRect());
      return limites.flatMap((r, i) => limites.slice(i + 1).filter(s =>
        r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top));
    });
    expect(cruces).toEqual([]);
    await page.screenshot({ path: info.outputPath("capitulo-" + width + ".png") });
    const vista = pez.locator(".abierto");
    const antes = await vista.evaluate(el => ({ x: el.scrollLeft, y: el.scrollTop }));
    await page.mouse.move(width * 0.73, height * 0.6);
    await page.mouse.down();
    await page.mouse.move(width * 0.42, height * 0.37, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => vista.evaluate(el => el.scrollLeft)).toBeGreaterThan(antes.x);
    await expect.poll(() => vista.evaluate(el => el.scrollTop)).toBeGreaterThan(antes.y);
    await expect(pez.locator(".desplegada")).toHaveCount(0);
    await pez.locator(".subrayado").nth(5).click();
    await expect(pez.locator(".desplegada")).toContainText("la montaña.");
    await expect(pez.locator(".desplegada .salto-texto")).toHaveCount(0);
    await expect(pez.locator(".ir")).toBeInViewport();
    await page.screenshot({ path: info.outputPath("ficha-" + width + ".png") });
    await pez.locator(".cerrar").click();
    await expect(pez.locator(".desplegada")).toHaveCount(0);
    await pez.locator('[data-modo-cap="leer"]').click();
    await expect(pez.locator(".entrada")).toHaveCount(42);
    await expect(pez.locator(".leer h2")).toHaveText("Capítulo 2");
    await expect(pez.locator(".del-cap")).toContainText("amanecer");
    expect(Number(await pez.locator(".pag").last().textContent())).toBeGreaterThan(1);
    await page.screenshot({ path: info.outputPath("leer-" + width + ".png") });
    await pez.locator(".mini").click();
  }
});

test("300 subrayados conservan todas las fichas y las acciones de teclado", async ({ page }, info) => {
  test.setTimeout(60000);
  await libroDenso(page, 300);
  await espina(page);
  const pez = page.locator("#espina");
  await expect(pez.locator(".aleta")).toHaveCount(300);
  // Medir en el navegador incluye la paginación, la lectura y el primer acomodo.
  const ms = await pez.evaluate(async el => {
    const t = performance.now();
    el.querySelector<HTMLButtonElement>(".apilada")!.click();
    while (!el.querySelector(".lamina")) await new Promise(requestAnimationFrame);
    el.querySelector(".lamina")!.getBoundingClientRect();
    return Math.round(performance.now() - t);
  });
  info.annotations.push({ type: "Apertura del capítulo", description: ms + " ms" });
  console.log("Capítulo con 300 subrayados, apertura en Edge", ms, "ms");
  await expect(pez.locator(".tramo")).toHaveCount(300);
  const fichas = pez.locator(".lamina .subrayado");
  await expect(fichas).toHaveCount(300);
  await fichas.first().focus();
  await page.keyboard.press("Enter");
  await expect(pez.locator(".desplegada")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pez.locator(".desplegada")).toHaveCount(0);
  await fichas.first().click();
  await pez.locator(".lamina").dispatchEvent("click");
  await expect(pez.locator(".desplegada")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(pez.locator(".pez")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pez).toBeHidden();
  await expect(page.locator("#btn-espina")).toBeFocused();
});

test.describe("el lienzo táctil", () => {
  test.use({ hasTouch: true, viewport: { width: 844, height: 390 }, colorScheme: "dark" });

  test("deslizar desplaza el lienzo y tocar abre la ficha en modo oscuro", async ({ page }, info) => {
    await libroDenso(page, 40);
    // El centro del párrafo ya está subrayado. Tocar ahí abriría su globo.
    await page.touchscreen.tap(422, 6);
    await page.locator("#btn-notas").tap();
    await page.locator("#btn-espina").tap();
    const pez = page.locator("#espina");
    await pez.locator(".apilada").tap();
    const vista = pez.locator(".abierto");
    await expect(vista).toBeVisible();
    const antes = await vista.evaluate(el => [el.scrollLeft, el.scrollTop]);
    const sesion = await page.context().newCDPSession(page);
    await sesion.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 650, y: 275 }] });
    for (let i = 1; i <= 8; i++) {
      await sesion.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 650 - i * 20, y: 275 - i * 16 }] });
    }
    await sesion.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => vista.evaluate(el => el.scrollLeft)).toBeGreaterThan(antes[0]);
    await expect.poll(() => vista.evaluate(el => el.scrollTop)).toBeGreaterThan(antes[1]);
    await expect(pez.locator(".desplegada")).toHaveCount(0);
    await pez.locator(".subrayado").nth(8).tap();
    await expect(pez.locator(".desplegada .ir")).toBeInViewport();
    await page.screenshot({ path: info.outputPath("ficha-oscura.png") });
    await pez.locator(".cerrar").tap();
    await expect(pez.locator(".desplegada")).toHaveCount(0);
  });
});
