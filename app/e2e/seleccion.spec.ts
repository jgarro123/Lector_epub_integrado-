// Usamos toques reales del emulador de Chromium. Un simple addRange no reproduce
// el retroceso que provocaba el movimiento horizontal al levantar el dedo.
import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

const libro = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));

type Vista = HTMLElement & {
  lastLocation: { range: Range; cfi: string; fraction: number };
  renderer: {
    page: number;
    start: number;
    goTo(lugar: { index: number; anchor: number }): Promise<void>;
    getContents(): { doc: Document; overlayer: { element: SVGElement } }[];
  };
};

test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });
test.beforeEach(async ({ page }) => {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(libro);
  await expect(page.locator("#btn-nota-capitulo")).toBeEnabled();
  await page.locator("foliate-view").evaluate(async el => {
    await (el as Vista).renderer.getContents()[0].doc.fonts.ready;
  });
});

const estado = (page: Page) => page.locator("foliate-view").evaluate(el => {
  const v = el as Vista;
  const { doc } = v.renderer.getContents()[0];
  const s = doc.getSelection()!;
  return {
    pagina: v.renderer.page, desplazamiento: v.renderer.start, fraccion: v.lastLocation.fraction,
    seleccion: s.toString().trim(),
  };
});

async function dedo(page: Page) {
  const sesion = await page.context().newCDPSession(page);
  return {
    apoyar: (x: number, y: number) => sesion.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }),
    mover: (x: number, y: number) => sesion.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] }),
    soltar: () => sesion.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }),
  };
}

async function iniciarEnSegunda(page: Page) {
  await page.locator("#btn-siguiente").tap();
  await expect.poll(async () => (await estado(page)).pagina).toBe(2);
  const inicio = await estado(page);
  const toque = await dedo(page);
  // «miraba» es la primera palabra de la segunda página con la fuente y el ancho de la prueba.
  await toque.apoyar(46, 106);
  await expect.poll(async () => (await estado(page)).seleccion).toBe("miraba");
  await expect(page.locator("#barra-seleccion")).toBeVisible();
  return { toque, inicio };
}

test("seleccionar la primera palabra y arrastrar hacia la derecha no vuelve a la página anterior", async ({ page }) => {
  const { toque, inicio } = await iniciarEnSegunda(page);
  for (let i = 1; i <= 8; i++) await toque.mover(46 + 21 * i, 106 + 12 * i);
  await toque.soltar();
  await page.waitForTimeout(800); // incluye el retroceso diferido de Foliate a los 700 ms
  const fin = await estado(page);
  expect(fin.pagina).toBe(2);
  expect(fin.desplazamiento).toBe(inicio.desplazamiento);
  expect(fin.seleccion).toMatch(/^miraba el horizonte/);
  await page.keyboard.press("Escape");
  await expect(page.locator("#barra-seleccion")).toBeHidden();
  // El gesto normal para hojear sigue funcionando después de cancelar.
  await toque.apoyar(60, 240);
  await toque.mover(180, 240);
  await toque.mover(300, 240);
  await toque.soltar();
  await expect.poll(async () => (await estado(page)).pagina).toBe(1);
});

test("salir del borde o soltar cancela el avance pendiente", async ({ page }) => {
  const { toque } = await iniciarEnSegunda(page);
  await toque.mover(200, 650);
  await toque.mover(170, 330);
  await page.waitForTimeout(550);
  expect((await estado(page)).pagina).toBe(2);
  await toque.mover(180, 650);
  await toque.soltar();
  await page.waitForTimeout(550);
  expect((await estado(page)).pagina).toBe(2);
  await expect(page.locator("#barra-seleccion")).toBeVisible();
});

test("las manijas nativas también pueden extender la selección sin recibir eventos táctiles del sistema", async ({ page }) => {
  const { toque } = await iniciarEnSegunda(page);
  await toque.soltar();
  await page.locator("foliate-view").evaluate(el => {
    const pagina = (el as Vista).lastLocation.range;
    const s = pagina.startContainer.ownerDocument!.getSelection()!;
    s.extend(pagina.endContainer, pagina.endOffset - 1);
  });
  await expect.poll(async () => (await estado(page)).pagina).toBe(3);
  await expect.poll(async () => (await estado(page)).seleccion).toMatch(/^miraba[\s\S]+Párrafo$/);
});

test("un mismo arrastre sigue dos páginas y guarda una sola marca desde la palabra original", async ({ page }) => {
  const { toque, inicio } = await iniciarEnSegunda(page);
  await toque.mover(160, 650);
  await expect.poll(async () => (await estado(page)).pagina).toBe(3);
  await page.waitForTimeout(750); // quedarse abajo no debe saltarse otra página
  expect((await estado(page)).pagina).toBe(3);
  expect((await estado(page)).seleccion).toMatch(/^miraba el horizonte[\s\S]+Párrafo$/);
  await toque.mover(215, 210);
  await toque.mover(195, 650);
  await expect.poll(async () => (await estado(page)).pagina).toBe(4);
  await expect.poll(async () => (await estado(page)).seleccion.length).toBeGreaterThan(1000);
  await toque.mover(165, 205);
  await toque.soltar();
  const final = await estado(page);
  expect(final.seleccion).toMatch(/^miraba el horizonte/);
  expect(final.seleccion).toMatch(/Párrafo 4[\s\S]+horizonte[\s\S]+$/);
  await page.locator("#colores-seleccion button").first().tap();
  await expect(page.locator("#barra-seleccion")).toBeHidden();
  const notas = await page.evaluate(() => new Promise<{ ancla: { fraccion: number; cita: string } }[]>(resolve => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const q = bd.result.transaction("notas").objectStore("notas").getAll();
      q.onsuccess = () => { bd.result.close(); resolve(q.result); };
    };
  }));
  expect(notas).toHaveLength(1);
  expect(notas[0].ancla).toMatchObject({ fraccion: inicio.fraccion, cita: final.seleccion });
  await page.reload();
  await expect(page.locator("#btn-nota-capitulo")).toBeEnabled();
  await tocarSubrayado(page);
  await expect(page.locator("#globo-cita")).toHaveText(final.seleccion);
});

async function irAlFinal(page: Page, index: number) {
  await page.locator("foliate-view").evaluate((el, index) =>
    (el as Vista).renderer.goTo({ index, anchor: 1 }), index);
  return page.locator("foliate-view").evaluate(el => {
    const rango = (el as Vista).lastLocation.range.cloneRange();
    rango.setStart(rango.endContainer, rango.endOffset - 40);
    const s = rango.startContainer.ownerDocument!.getSelection()!;
    s.removeAllRanges();
    s.addRange(rango);
    return rango.toString().trim();
  });
}

async function tocarSubrayado(page: Page) {
  const punto = await page.locator("foliate-view").evaluate(el => {
    const { overlayer } = (el as Vista).renderer.getContents()[0];
    const rect = Array.from(overlayer.element.querySelectorAll("rect"), el => el.getBoundingClientRect())
      .find(r => r.width > 5 && r.x >= 0 && r.right <= innerWidth);
    return rect && { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  expect(punto).toBeTruthy();
  await page.touchscreen.tap(punto!.x, punto!.y);
  await expect(page.locator("#globo-nota")).toBeVisible();
}

test("al cruzar capítulos los dos tramos abren, editan y borran la misma nota", async ({ page }) => {
  const texto = await irAlFinal(page, 0);
  await page.locator("#btn-continuar-seleccion").tap();
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  await expect.poll(async () => (await estado(page)).seleccion).toBe("Capítulo");
  await page.locator("#btn-nota-seleccion").tap();
  await expect(page.locator("#globo-cita")).toHaveText(texto + "\n\nCapítulo");
  await page.locator("#editor-nota").fill("Cruce de capítulo");
  await page.locator("#btn-cerrar-globo").tap();
  await expect(page.locator("#globo-nota")).toBeHidden();
  await page.reload();
  await expect(page.locator("#btn-nota-capitulo")).toBeEnabled();
  await tocarSubrayado(page);
  await expect(page.locator("#globo-contenido")).toHaveText("Cruce de capítulo");
  await page.locator("#globo-contenido").tap();
  await page.locator("#editor-nota").fill("Ambos lados");
  await page.locator("#btn-cerrar-globo").tap();
  await page.locator("#btn-anterior").tap();
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  await tocarSubrayado(page);
  await expect(page.locator("#globo-contenido")).toHaveText("Ambos lados");
  await page.locator("#btn-borrar-nota").tap();
  await page.locator("#btn-borrar-nota").tap();
  await expect(page.locator("#globo-nota")).toBeHidden();
  await page.locator("#btn-siguiente").tap();
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  expect(await page.locator("foliate-view").evaluate(el =>
    (el as Vista).renderer.getContents()[0].overlayer.element.childElementCount)).toBe(0);
});

test("al final del libro no hay avance y se conserva la selección", async ({ page }) => {
  const texto = await irAlFinal(page, 2);
  await expect(page.locator("#barra-seleccion")).toBeVisible();
  await expect(page.locator("#btn-continuar-seleccion")).toBeHidden();
  const antes = await estado(page);
  await page.keyboard.press("PageDown");
  expect(await estado(page)).toEqual(antes);
  await page.locator("#btn-nota-seleccion").tap();
  await expect(page.locator("#globo-cita")).toHaveText(texto);
});
