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
  await expect(pez.locator(".barra-nota")).toHaveCount(2);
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
// marcas comparten la misma página para ejercer las barras y las pistas.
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
    await expect(pez.locator(".barra-nota")).toHaveCount(41);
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
    const antes = await vista.evaluate(el => ({ x: el.scrollLeft, y: el.scrollTop, resto: el.scrollHeight - el.clientHeight - el.scrollTop }));
    // Se arrastra hacia donde quede dibujo por descubrir: arriba o abajo de la espina.
    const subir = antes.y > antes.resto;
    expect(Math.max(antes.y, antes.resto)).toBeGreaterThan(0);
    await page.mouse.move(width * 0.73, height * (subir ? 0.37 : 0.6));
    await page.mouse.down();
    await page.mouse.move(width * 0.42, height * (subir ? 0.6 : 0.37), { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => vista.evaluate(el => el.scrollLeft)).toBeGreaterThan(antes.x);
    await expect.poll(() => vista.evaluate((el, y) => Math.sign(el.scrollTop - y), antes.y)).toBe(subir ? -1 : 1);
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
  // Una barra por nota (y la del margen), cada una en su sitio: ninguna tapa a otra.
  const barras = pez.locator(".barra-nota");
  await expect(barras).toHaveCount(301);
  const sitios = await barras.evaluateAll(els => els.map(el => {
    const l = el as SVGLineElement;
    return { x: l.x1.baseVal.value, recta: l.x1.baseVal.value === l.x2.baseVal.value, abajo: l.y2.baseVal.value > l.y1.baseVal.value, w: parseFloat(l.getAttribute("stroke-width")!) };
  }));
  expect(sitios.every(s => s.recta)).toBe(true);
  for (const abajo of [true, false]) {
    const xs = sitios.filter(s => s.abajo === abajo).map(s => s.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(sitios[0].w);
  }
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

  // Dos dedos separados «de» píxeles que terminan a «a» píxeles, alrededor de un centro.
  // En vertical la espina está girada: el gesto va de arriba abajo.
  async function pellizco(page: Page, x: number, y: number, de: number, a: number, vertical = false) {
    const sesion = await page.context().newCDPSession(page);
    const dedos = (d: number) => [-1, 1].map((s, id) =>
      ({ id, x: vertical ? x : x + (s * d) / 2, y: vertical ? y + (s * d) / 2 : y }));
    const [primero] = dedos(de);
    // El segundo dedo llega tarde, cuando el primero ya empezó a moverse.
    await sesion.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [primero] });
    await sesion.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...primero, y: primero.y + 3 }] });
    await sesion.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: dedos(de) });
    for (let i = 1; i <= 8; i++) {
      await sesion.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: dedos(de + ((a - de) * i) / 8) });
    }
    await page.waitForTimeout(50);
    await sesion.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sesion.detach();
  }

  for (const vertical of [false, true]) {
    test(`dos dedos acercan y alejan el libro y el capítulo, vertical ${vertical}`, async ({ page }) => {
      test.setTimeout(60000);
      await libroDenso(page, 40);
      await page.touchscreen.tap(422, 6);
      await page.locator("#btn-notas").tap();
      await page.locator("#btn-espina").tap();
      const pez = page.locator("#espina");
      if (vertical) await page.setViewportSize({ width: 390, height: 844 });
      await expect(pez.locator(".pantalla")).toHaveCSS("transform", vertical ? /matrix/ : "none");
      if (vertical) await pez.locator(".girar").tap();
      const largo = (el: Element) => (el as HTMLElement).offsetWidth;

      // El libro: la espina se estira, aparecen las notas que no cabían y no se abre nada.
      const fichitas = pez.locator(".fichita[data-saltar]");
      const antes = await fichitas.count();
      const medio = vertical ? [180, 422] : [422, 210];
      await pellizco(page, medio[0], medio[1], 80, 320, vertical);
      expect(await pez.locator(".pez").evaluate(largo)).toBeGreaterThan(2000);
      await expect.poll(() => fichitas.count()).toBeGreaterThan(antes);
      await expect(pez.locator(".mini")).toHaveCount(0);
      const recordado = await pez.locator(".abierto").evaluate(el => el.scrollLeft);
      expect(recordado).toBeGreaterThan(100);

      await pez.locator(".vertebra-zona").nth(1).evaluate(el => (el as HTMLElement).click());
      const mesa = pez.locator(".mesa"), lamina = pez.locator(".lamina");
      await expect(lamina).toBeVisible();
      const natural = await lamina.evaluate(largo);
      expect(await mesa.evaluate(largo)).toBe(natural);

      // El pasaje bajo los dedos se queda bajo los dedos (lejos de los bordes, que no se pueden pasar).
      await pez.locator(".abierto").evaluate(el => { el.scrollLeft = 700; });
      const cercana = await pez.locator(".ficha-cita.subrayado").evaluateAll((els, [x, y]) => {
        const lejos = els.map(el => { const r = el.getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y); });
        return lejos.indexOf(Math.min(...lejos));
      }, medio);
      const ficha = pez.locator(".ficha-cita.subrayado").nth(cercana);
      const centro = async () => { const r = (await ficha.boundingBox())!; return [r.x + r.width / 2, r.y + r.height / 2, r.width]; };
      const [fx, fy, w] = await centro();
      await pellizco(page, fx, fy, 90, 60, vertical);
      const [gx, gy, menor] = await centro();
      expect(menor / w).toBeCloseTo(60 / 90, 1);
      expect(Math.abs(vertical ? gy - fy : gx - fx)).toBeLessThan(12);
      await expect(pez.locator(".desplegada")).toHaveCount(0);

      // Muy lejos cabe el capítulo entero, y la ficha se abre a tamaño de lectura.
      await pellizco(page, medio[0], medio[1], 330, 30, vertical);
      const cabe = await pez.locator(".abierto").evaluate(el => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]);
      expect(Math.max(...cabe)).toBeLessThanOrEqual(1);
      await pez.locator(".subrayado").nth(8).tap();
      await expect(pez.locator(".desplegada .ir")).toBeInViewport();
      const abierta = (await pez.locator(".desplegada").boundingBox())!;
      expect(vertical ? abierta.height : abierta.width).toBeCloseTo(360, 0);
      await pez.locator(".cerrar").tap();

      // Volver al libro lo encuentra como estaba.
      await pez.locator(".mini").tap();
      await expect(pez.locator(".pez")).toBeVisible();
      expect(Math.abs(await pez.locator(".abierto").evaluate(el => el.scrollLeft) - recordado)).toBeLessThan(3);
    });
  }

  test("el lienzo sigue un poco al soltar, y tocarlo para frenarlo no abre nada", async ({ page }) => {
    await libroDenso(page, 40);
    await page.touchscreen.tap(422, 6);
    await page.locator("#btn-notas").tap();
    await page.locator("#btn-espina").tap();
    const pez = page.locator("#espina");
    await pez.locator(".apilada").tap();
    const vista = pez.locator(".abierto");
    await expect(vista).toBeVisible();
    const sesion = await page.context().newCDPSession(page);
    await sesion.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 700, y: 275 }] });
    for (let i = 1; i <= 10; i++) {
      await sesion.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 700 - i * 30, y: 275 }] });
    }
    await sesion.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const alSoltar = await vista.evaluate(el => el.scrollLeft);
    await expect.poll(() => vista.evaluate(el => el.scrollLeft)).toBeGreaterThan(alSoltar + 5);
    await page.touchscreen.tap(400, 300);
    const frenado = await vista.evaluate(el => el.scrollLeft);
    await page.waitForTimeout(200);
    expect(await vista.evaluate(el => el.scrollLeft)).toBe(frenado);
    await expect(pez.locator(".desplegada")).toHaveCount(0);
  });
});

test("en el PC, Ctrl + rueda, las teclas y el doble clic acercan y alejan", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await libroDenso(page, 40);
  await espina(page);
  const pez = page.locator("#espina");
  const largo = () => pez.locator(".mesa, .pez").evaluate(el => (el as HTMLElement).offsetWidth);
  const inicial = await largo();
  await page.mouse.move(700, 420);
  await page.keyboard.down("Control");
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(largo).toBeGreaterThan(inicial * 1.8);
  // La rueda sola recorre la espina.
  const antes = await pez.locator(".abierto").evaluate(el => el.scrollLeft);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => pez.locator(".abierto").evaluate(el => el.scrollLeft)).toBeGreaterThan(antes);
  await page.keyboard.press("0");
  await expect.poll(largo).toBe(inicial);
  await page.keyboard.press("+");
  await expect.poll(largo).toBeGreaterThan(inicial * 1.15);
  await page.keyboard.press("-");
  await expect.poll(largo).toBe(inicial);

  await pez.locator(".apilada").click();
  await expect(pez.locator(".lamina")).toBeVisible();
  const lectura = await largo();
  expect(lectura).toBeGreaterThan(1366);
  await page.mouse.dblclick(60, 700); // papel vacío bajo la columna del título
  await expect.poll(largo).toBeLessThanOrEqual(1366);
  await page.mouse.dblclick(60, 700);
  await expect.poll(largo).toBe(lectura);
});

test("anterior y siguiente recorren todos los capítulos sin salir, con el ratón y con el teclado", async ({ page }) => {
  await abrir(page);
  await seleccionar(page);
  await page.locator("#colores-seleccion button").first().click();
  await expect(page.locator(".regla-marca")).toHaveCount(1);
  const antes = await guardadoQuieto(page);
  await espina(page);
  const pez = page.locator("#espina");
  await pez.locator(".vertebra-zona").first().click();
  const anterior = pez.getByRole("button", { name: "Capítulo anterior" });
  const siguiente = pez.getByRole("button", { name: "Capítulo siguiente" });
  const titulo = pez.locator(".titulo-cap");
  await expect(titulo).toHaveText("CapítuloI");
  await expect(anterior).toHaveAttribute("aria-disabled", "true");
  const sitio = await siguiente.boundingBox();

  // La ficha desplegada se cierra, y el capítulo sin notas también se visita.
  await pez.locator("[data-ficha]").click();
  await expect(pez.locator(".desplegada")).toBeVisible();
  await siguiente.click();
  await expect(titulo).toHaveText("CapítuloII");
  await expect(pez.locator(".desplegada, [data-ficha]")).toHaveCount(0);
  expect(await siguiente.boundingBox()).toEqual(sitio);
  await siguiente.click();
  await expect(titulo).toHaveText("CapítuloIII");
  await expect(siguiente).toHaveAttribute("aria-disabled", "true");
  expect(await siguiente.boundingBox()).toEqual(sitio);
  // El foco no salta: Intro repetido avanza, y en el último no pasa nada.
  await expect(siguiente).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(titulo).toHaveText("CapítuloIII");

  // Varios toques en el mismo instante: solo queda el último, con su propia medición.
  await pez.locator(".paso-cap").evaluate(() => {
    for (let i = 0; i < 2; i++) document.querySelector<HTMLElement>('#espina [data-paso="-1"]')!.click();
  });
  await expect(pez.locator("[data-ficha]")).toHaveCount(1);
  await expect(titulo).toHaveText("CapítuloI");
  await expect(pez.locator(".lamina")).toHaveCount(1);
  await expect(pez.locator(".preparando")).toHaveCount(0);

  // «Leer» se conserva al pasar, y su texto empieza debajo de los botones, que siguen en su sitio.
  await pez.locator('[data-modo-cap="leer"]').click();
  await expect(pez.locator(".leer .entrada")).toHaveCount(1);
  await page.keyboard.press("ArrowRight"); // leyendo bastan las flechas
  await expect(pez.locator(".leer h2")).toHaveText("Capítulo 2");
  expect(await siguiente.boundingBox()).toEqual(sitio);
  const [leer, botones] = [(await pez.locator(".leer").boundingBox())!, (await pez.locator(".paso-cap").boundingBox())!];
  expect(leer.y).toBeGreaterThanOrEqual(botones.y + botones.height);
  await pez.locator('[data-modo-cap="espina"]').click();
  await expect(titulo).toHaveText("CapítuloII");
  await page.keyboard.press("ArrowRight"); // en «Espina», solas mueven el dibujo
  await expect(titulo).toHaveText("CapítuloII");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(titulo).toHaveText("CapítuloIII");
  await page.keyboard.press("ArrowLeft"); // el foco quedó en su botón
  await expect(titulo).toHaveText("CapítuloII");
  // Atrás no repasa lo visto: vuelve al libro entero, y ahí sigue el avance de siempre.
  await page.keyboard.press("Escape");
  await expect(pez.locator(".pez")).toBeVisible();
  await expect(pez.locator(".paso-cap")).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect((await guardado(page)).progreso.cfi).toBe(antes.progreso.cfi);
});

test("cerrarla en horizontal, girar el teléfono y abrirla otra vez la deja en su sitio", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await abrir(page);
  await espina(page);
  const pez = page.locator("#espina");
  const pantalla = pez.locator(".pantalla");
  for (const [width, height] of [[390, 844], [844, 390]]) {
    await pez.locator(".volver-cajon").click();
    await expect(pez).toBeHidden();
    await page.setViewportSize({ width, height });
    await page.locator("#btn-espina").click();
    await expect(pez.locator(".pez")).toBeVisible();
    // Antes, el navegador la desplazaba para enfocar un botón y quedaba en blanco.
    await expect.poll(async () => {
      const r = (await pantalla.boundingBox())!;
      return [r.x, r.y, r.width, r.height].map(Math.round);
    }).toEqual([0, 0, width, height]);
    expect(await pez.evaluate(el => [el.scrollLeft, el.scrollTop])).toEqual([0, 0]);
  }
});
