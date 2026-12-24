// Una sola regla para cerrar, el botón Atrás de Android y las comodidades de lectura.
import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { abrir, cajon, irACapitulo, paginaLimpia, seleccionar } from "./ayudas-cajon";
import { abrirHistoria, historia, lugar, portada, rango, sembrarHistoria, todoLoGuardado } from "./ayudas-historia";
import { mostrarBarras } from "./barras";

const libro = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));

type VistaLibro = HTMLElement & {
  lastLocation: { range: Range };
  renderer: HTMLElement & { page: number; pages: number; start: number; size: number };
};
const pagina = (page: Page) => page.locator("foliate-view").evaluate(el => {
  const { page, start, size } = (el as VistaLibro).renderer;
  return Math.abs(start / size - page) < 0.01 ? page : -1;
});

// Las hojas entran deslizándose: se mide cuando ya están en su sitio.
async function quieta(page: Page, hoja: string) {
  await expect(page.locator(hoja)).toBeVisible();
  await page.locator(hoja).evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
}

test.describe("tocar la página cierra lo que esté abierto", () => {
  for (const [nombre, boton, hoja] of [
    ["Aa", "#btn-aa", "#panel-pagina"], ["el cajón", "#btn-notas", "#hoja-cajon-libro"],
    ["la lupa", "#btn-buscar", "#hoja-busqueda"], ["el índice", "#regla-lectura", "#hoja-indice"],
  ]) {
    test(nombre, async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 1280 });
      await abrir(page);
      for (const x of [400, 60]) { // en el centro y a un lado
        await mostrarBarras(page);
        await page.locator(boton).click();
        await expect(page.locator(hoja)).toBeVisible();
        await page.mouse.click(x, 250);
        await expect(page.locator(hoja)).toBeHidden();
      }
      expect(await pagina(page)).toBe(1);
    });
  }

  test("la nota, que además se guarda", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 1280 });
    await abrir(page);
    await seleccionar(page);
    await page.locator("#btn-nota-seleccion").click();
    await page.locator("#editor-nota").fill("Una idea");
    await page.mouse.click(60, 400);
    await expect(page.locator("#globo-nota")).toBeHidden();
    await cajon(page);
    await expect(page.locator("#lista-cajon .ficha-extracto")).toHaveText("Una idea");
  });
});

test("pasar la página cierra la nota de la página que se deja y la guarda", async ({ page }) => {
  await abrir(page);
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await page.locator("#editor-nota").fill("Antes de seguir");
  await page.locator("#editor-nota").blur();
  await page.keyboard.press("PageDown");
  await expect(page.locator("#globo-nota")).toBeHidden();
  await expect(page.locator("#barra")).toBeHidden();
  await cajon(page);
  await expect(page.locator("#lista-cajon .ficha-extracto")).toHaveText("Antes de seguir");
});

test("al pasar página las barras se van enseguida y se pueden volver a mostrar", async ({ page }) => {
  await abrir(page);
  await mostrarBarras(page);
  // Todo en el mismo instante: la página nueva todavía viene en camino.
  expect(await page.evaluate(async () => {
    document.getElementById("btn-siguiente")!.click();
    await new Promise(r => setTimeout(r));
    return document.body.classList.contains("barras-visibles");
  })).toBe(false);
  await mostrarBarras(page);
  await expect.poll(() => pagina(page)).toBe(2);
  await page.waitForTimeout(200);
  await expect(page.locator("#barra")).toBeVisible();
});

// Al soltar el dedo, foliate acomoda la página más cercana. Mientras se desliza, la más cercana es
// la que se acaba de dejar, y un simple toque la devolvía. El deslizamiento se mueve aquí cuadro a
// cuadro: así el toque llega siempre al 36 % del camino, vaya el equipo rápido o lento.
for (const zona of ["el texto", "el margen"]) {
  test(`tocar ${zona} mientras se desliza la página no la devuelve, y arrastrar sigue pasándola`, async ({ page }) => {
    await abrir(page);
    await expect.poll(() => pagina(page)).toBe(1);
    const gesto = (arrastrar: boolean) => page.locator("foliate-view").evaluate(async (el, { enTexto, arrastrar }) => {
      const { renderer } = el as HTMLElement & { renderer: HTMLElement & { getContents(): { doc: Document }[] } };
      const pendientes: FrameRequestCallback[] = [];
      const original = window.requestAnimationFrame;
      window.requestAnimationFrame = f => pendientes.push(f);
      const cuadro = async (ms: number) => {
        pendientes.splice(0).forEach(f => f(ms));
        await new Promise(listo => setTimeout(listo));
      };
      const destino = enTexto ? renderer.getContents()[0].doc.body : renderer;
      const { Touch, TouchEvent } = destino.ownerDocument.defaultView as Window & typeof globalThis;
      const dedo = (tipo: string, x: number) => {
        const t = new Touch({ identifier: 1, target: destino, clientX: x, clientY: 200, screenX: x, screenY: 200 });
        destino.dispatchEvent(new TouchEvent(tipo, {
          bubbles: true, cancelable: true, composed: true, changedTouches: [t], touches: tipo === "touchend" ? [] : [t],
        }));
      };
      if (arrastrar) {
        dedo("touchstart", 700);
        for (let x = 680; x >= 300; x -= 20) dedo("touchmove", x);
        dedo("touchend", 300);
      } else {
        document.getElementById("btn-siguiente")!.click();
        await cuadro(0);
        await cuadro(0);
        await cuadro(60);
        dedo("touchstart", 300);
        dedo("touchend", 300);
      }
      for (let ms = 80; ms <= 700; ms += 20) await cuadro(ms);
      window.requestAnimationFrame = original;
    }, { enTexto: zona === "el texto", arrastrar });
    await gesto(false);
    expect(await pagina(page)).toBe(2);
    await gesto(true);
    expect(await pagina(page)).toBe(3);
  });
}

test("dos Esc seguidos cierran la nota y también el cajón, sin perder el texto", async ({ page }) => {
  await abrir(page);
  await cajon(page);
  await page.locator("#btn-cajon-capitulo").click();
  await expect(page.locator("#editor-capitulo")).toBeFocused();
  await page.locator("#editor-capitulo").fill("Escrito deprisa");
  await page.evaluate(() => {
    const esc = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    esc();
    esc();
  });
  await expect(page.locator(".hoja:visible")).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(page.locator(".hoja:visible")).toHaveCount(0);
  await cajon(page);
  await expect(page.locator("#lista-cajon")).toContainText("Escrito deprisa");
});

test("al cerrar una nota abierta desde el cajón se vuelve a la misma vista", async ({ page }) => {
  await abrir(page);
  await seleccionar(page);
  await page.locator("#colores-seleccion button").first().click();
  await cajon(page);
  await page.locator("#buscar-cajon").fill("parrafo");
  await page.locator("#lista-cajon .ficha-cajon").click();
  await expect(page.locator("#globo-nota")).toBeVisible();
  await page.locator("#btn-cerrar-globo").click();
  await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
  await expect(page.locator("#buscar-cajon")).toHaveValue("parrafo");
  // Tocar la página, en cambio, es querer leer.
  await page.locator("#lista-cajon .ficha-cajon").click();
  await expect(page.locator("#globo-nota")).toBeVisible();
  await paginaLimpia(page);
  await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
});

test.describe("botón Atrás de Android", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; Tablet) Chrome/130 Safari/537.36", viewport: { width: 800, height: 1280 } });

  // Un Tauri de mentira con lo justo: recibe la escucha del botón y anota si la app pide salir.
  async function prepararAtras(page: Page) {
    await page.addInitScript(() => {
      const avisos = new Map<number, (m: unknown) => void>();
      let canal: ((m: unknown) => void) | undefined;
      let n = 0, orden = 0;
      Object.assign(window, {
        isTauri: true,
        salidas: 0,
        atras: () => canal?.({ index: orden++, message: { canGoBack: false } }),
        __TAURI_INTERNALS__: {
          transformCallback: (f: (m: unknown) => void) => { avisos.set(++n, f); return n; },
          unregisterCallback: (id: number) => avisos.delete(id),
          invoke: async (orden: string, args: { event?: string; handler?: { id: number } }) => {
            if (orden === "plugin:app|register_listener" && args.event === "back-button") canal = avisos.get(args.handler!.id);
            if (orden === "plugin:app|exit") (window as unknown as { salidas: number }).salidas++;
            if (orden === "plugin:app|version") return "0.4.2";
          },
        },
      });
    });
  }
  const atras = (page: Page) => page.evaluate(() => (window as unknown as { atras(): void }).atras());
  const salidas = (page: Page) => page.evaluate(() => (window as unknown as { salidas: number }).salidas);

  test("da un paso atrás cada vez y solo sale desde la biblioteca", async ({ page }) => {
    test.setTimeout(60000);
    await prepararAtras(page);
    await abrir(page);
    await seleccionar(page);
    await page.locator("#colores-seleccion button").first().click();

    // La espina: ficha, capítulo, espina y cajón.
    await cajon(page);
    await page.locator("#btn-espina").click();
    const espina = page.locator("#espina");
    await espina.locator(".vertebra-zona").first().click();
    await espina.locator(".ficha-cita").first().click();
    await expect(espina.locator(".desplegada")).toBeVisible();
    await atras(page);
    await expect(espina.locator(".desplegada")).toHaveCount(0);
    await atras(page);
    await expect(espina.locator(".pez")).toBeVisible();
    await atras(page);
    await expect(espina).toBeHidden();
    await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
    await atras(page);
    await expect(page.locator("#hoja-cajon-libro")).toBeHidden();

    // Una selección.
    await seleccionar(page);
    await atras(page);
    await expect(page.locator("#barra-seleccion")).toBeHidden();

    // La lupa: primero las flechas entre resultados.
    await page.keyboard.press("Control+f");
    await page.locator("#texto-busqueda").fill("parrafo");
    await page.locator(".resultado-busqueda button").first().click();
    await expect(page.locator("#navegar-busqueda")).toBeVisible();
    await atras(page);
    await expect(page.locator("#navegar-busqueda")).toBeHidden();
    await expect(page.locator("body")).toHaveAttribute("data-vista", "lector");

    // El libro. «Volver a donde ibas» no se gasta con Atrás.
    await atras(page);
    await expect(page.locator("body")).toHaveAttribute("data-vista", "biblioteca");
    expect(await salidas(page)).toBe(0);

    await page.locator("#sello-drive").click();
    await expect(page.locator("#panel-drive")).toBeVisible();
    await atras(page);
    await expect(page.locator("#panel-drive")).toBeHidden();
    expect(await salidas(page)).toBe(0);
    await atras(page);
    await expect.poll(() => salidas(page)).toBe(1);
  });

  test("de un pasaje vuelve a la historia, al mismo punto y acercamiento, y luego a la biblioteca", async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await prepararAtras(page);
    await sembrarHistoria(page, [{ titulo: "La casa", leido: rango(110, 20), conNotas: true }]);
    // Al mostrarse, la biblioteca elige la nota del día y la anota. Aquí, antes de mirar lo guardado.
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-vista", "biblioteca");
    await abrirHistoria(page);
    const todo = await lugar(page), espina = page.locator("#espina");
    await historia(page).locator("[data-periodo]").first().click();
    await expect(historia(page).locator(".donde")).toBeVisible();
    const mirando = await lugar(page), antes = await todoLoGuardado(page);
    const seMiraLoMismo = async (sitio: typeof mirando) => {
      const ahora = await lugar(page);
      expect(parseFloat(ahora.ancho)).toBeCloseTo(parseFloat(sitio.ancho), 0);
      expect(Math.abs(ahora.izquierda - sitio.izquierda)).toBeLessThanOrEqual(2);
    };

    // Dentro de la espina, primero el capítulo y después la espina.
    await portada(page, "La casa").click();
    await espina.locator(".vertebra-zona").first().click();
    await expect(espina.locator(".titulo-cap")).toBeVisible();
    await atras(page);
    await expect(espina.locator(".pez")).toBeVisible();
    await atras(page);
    await expect(espina).toBeHidden();
    await expect(page.locator("body")).toHaveAttribute("data-vista", "biblioteca");
    await seMiraLoMismo(mirando);

    // De la espina a la página de un capítulo, y de ahí a la historia.
    await portada(page, "La casa").click();
    await espina.locator(".vertebra-zona").first().click();
    await espina.locator("[data-ir-capitulo]").click();
    await expect(historia(page)).toBeHidden();
    await expect(page.locator("body")).toHaveAttribute("data-vista", "lector");
    await expect(page.locator("#progreso")).toContainText("%");
    await atras(page);
    await expect(historia(page)).toBeVisible();
    await expect(portada(page, "La casa")).toBeFocused();
    await seMiraLoMismo(mirando);
    expect(await todoLoGuardado(page)).toEqual(antes);

    // Lo que se había acercado, la historia y, por último, la app.
    await atras(page);
    await expect.poll(() => lugar(page)).toEqual(todo);
    await atras(page);
    await expect(historia(page)).toBeHidden();
    expect(await salidas(page)).toBe(0);
    await atras(page);
    await expect.poll(() => salidas(page)).toBe(1);
  });
});

test.describe("el panel no tapa lo que se lee", () => {
  // Dónde termina la columna de texto y dónde empieza el panel, en la pantalla.
  const medidas = (page: Page, hoja: string) => page.locator("foliate-view").evaluate((el, hoja) => {
    const rango = (el as VistaLibro).lastLocation.range;
    const marco = rango.startContainer.ownerDocument!.defaultView!.frameElement!.getBoundingClientRect();
    const cajas = Array.from(rango.getClientRects()).filter(c => c.width > 1);
    return {
      izquierda: marco.left + Math.min(...cajas.map(c => c.left)),
      derecha: marco.left + Math.max(...cajas.map(c => c.right)),
      panel: document.querySelector(hoja)!.getBoundingClientRect().left,
      texto: rango.toString(),
    };
  }, hoja);

  test("en la tablet horizontal la página se corre sin volver a repartir el texto", async ({ page }) => {
    await page.setViewportSize({ width: 1133, height: 744 });
    await abrir(page);
    await mostrarBarras(page);
    const antes = await medidas(page, "#zona-lectura");
    await page.locator("#btn-aa").click();
    await page.locator("#panel-pagina").getByText("Más ajustes").click();
    await page.locator('#panel-pagina [data-columnas="1"]').click();
    await expect.poll(async () => {
      const m = await medidas(page, "#panel-pagina");
      return m.derecha <= m.panel;
    }).toBe(true);
    expect((await medidas(page, "#panel-pagina")).izquierda).toBeGreaterThanOrEqual(0);
    const conPanel = await medidas(page, "#panel-pagina");
    await page.keyboard.press("Escape");
    await expect(page.locator("#zona-lectura")).not.toHaveAttribute("style", /translate/);
    await expect.poll(async () => (await medidas(page, "#zona-lectura")).izquierda).toBeGreaterThan(conPanel.izquierda);
    expect((await medidas(page, "#zona-lectura")).texto).toBe(conPanel.texto);
    expect(antes.texto.length).toBeGreaterThan(0);
  });

  test("con dos columnas queda a la vista la del pasaje", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 800 });
    await abrir(page);
    await mostrarBarras(page);
    await page.locator("#btn-aa").click();
    await page.locator("#panel-pagina").getByText("Más ajustes").click();
    await page.locator('#panel-pagina [data-columnas="2"]').click();
    await page.keyboard.press("Escape");
    await paginaLimpia(page);
    // Un subrayado al final de la página: está en la segunda columna.
    await page.locator("foliate-view").evaluate(el => {
      const r = (el as VistaLibro).lastLocation.range.cloneRange();
      r.setStart(r.endContainer, r.endOffset - 12);
      const s = r.startContainer.ownerDocument!.getSelection()!;
      s.removeAllRanges();
      s.addRange(r);
    });
    await page.locator("#btn-nota-seleccion").click();
    await expect(page.locator("#globo-nota")).toBeVisible();
    await expect.poll(() => page.locator("foliate-view").evaluate(el => {
      const r = (el as VistaLibro).lastLocation.range;
      const marco = r.startContainer.ownerDocument!.defaultView!.frameElement!.getBoundingClientRect();
      const ultima = Array.from(r.getClientRects()).filter(c => c.width > 1).pop()!;
      return marco.left + ultima.right <= document.querySelector("#globo-nota")!.getBoundingClientRect().left;
    })).toBe(true);
  });

  test("con el teléfono girado la nota se pone al otro lado del pasaje", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await abrir(page);
    await seleccionar(page);
    await page.locator("#btn-nota-seleccion").click();
    await quieta(page, "#globo-nota");
    const nota = (await page.locator("#globo-nota").boundingBox())!;
    expect(nota.width).toBeLessThanOrEqual(422);
    expect(nota.y + nota.height).toBeLessThanOrEqual(391);
    const lado = await page.locator("body").getAttribute("data-lado");
    expect(nota.x).toBe(lado === "derecha" ? 422 : 0);
  });
});

test("la rueda del ratón pasa páginas y espera si hay un panel abierto", async ({ page }) => {
  await abrir(page);
  await page.mouse.move(500, 350);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => pagina(page)).toBe(2);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => pagina(page)).toBe(1);
  await mostrarBarras(page);
  await page.locator("#btn-aa").click();
  await page.mouse.move(120, 350);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(500);
  expect(await pagina(page)).toBe(1);
});

test("la página se desliza hasta su sitio, salvo si el sistema pide menos movimiento", async ({ page }) => {
  await abrir(page);
  const animada = () => page.locator("foliate-view").evaluate(el => (el as VistaLibro).renderer.hasAttribute("animated"));
  expect(await animada()).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  expect(await animada()).toBe(false);
});

test("«Nota» subraya con el último color elegido, también al volver a abrir", async ({ page }) => {
  await abrir(page);
  await seleccionar(page);
  const tercero = page.locator("#colores-seleccion button").nth(2);
  const color = await tercero.getAttribute("data-color");
  await tercero.click();
  await page.reload();
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await irACapitulo(page, 2);
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await expect(page.locator(`#colores-globo [data-color="${color}"]`)).toHaveAttribute("aria-pressed", "true");
});

test("los botones pequeños se pueden tocar en 48 píxeles", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page);
  // Zona que de verdad responde al dedo: el botón y lo que lo amplía con ::before.
  const toque = (selector: string) => page.locator(selector).first().evaluate(el => {
    const { left, top, width, height } = el.getBoundingClientRect();
    const x = left + width / 2, y = top + height / 2;
    // Devuelve los lados que no responden, para que un fallo diga cuál es.
    return Object.entries({ izquierda: [-23, 0], derecha: [23, 0], arriba: [0, -23], abajo: [0, 23] })
      .filter(([, [dx, dy]]) => !el.contains(document.elementFromPoint(x + dx, y + dy)))
      .map(([lado, [dx, dy]]) => lado + " " + document.elementFromPoint(x + dx, y + dy)?.outerHTML.slice(0, 60)).join("; ");
  });
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await quieta(page, "#globo-nota");
  for (const s of ["#btn-cerrar-globo", "#colores-globo button", "#estilos-globo button", "#btn-borrar-nota"]) {
    expect(await toque(s), s).toBe("");
  }
  await page.keyboard.press("Escape");
  await cajon(page);
  await quieta(page, "#hoja-cajon-libro");
  for (const s of ["#btn-cerrar-cajon-libro", "#btn-espina", "#btn-filtrar-cajon", "#btn-cajon-capitulo"]) {
    expect(await toque(s), s).toBe("");
  }
  await page.locator("#btn-espina").click();
  await page.locator("#espina .girar").click(); // el letrero se quita al tocarlo
  await expect(page.locator("#espina .girar")).toBeHidden();
  for (const s of ["#espina .volver-cajon", "#espina .interruptor .activo"]) expect(await toque(s), s).toBe("");
  await page.locator("#espina .vertebra-zona").first().click();
  for (const s of ["#espina .mini", "#espina [data-paso='1']", "#espina [data-ir-capitulo]", "#espina [data-modo-cap=leer]"]) {
    expect(await toque(s), s).toBe("");
  }
  // Y se ven pequeños, para no tapar las fichas. La espina está girada: su alto es el ancho en pantalla.
  for (const s of ["#espina [data-ir-capitulo]", "#espina .modo-cap", "#espina .interruptor"]) {
    expect((await page.locator(s).boundingBox())!.width, s).toBeLessThanOrEqual(28);
  }
});

test("el letrero «Gira el teléfono» se va solo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page);
  await cajon(page);
  await page.locator("#btn-espina").click();
  await expect(page.locator("#espina .girar")).toBeVisible();
  await expect(page.locator("#espina .girar")).toBeHidden({ timeout: 6000 });
});

test("un EPUB dañado se explica con su nombre, también si otro libro sí se añadió", async ({ page }) => {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  const roto = { name: "roto.epub", mimeType: "application/epub+zip", buffer: Buffer.from("esto no es un libro") };
  await page.locator("#selector").setInputFiles(roto);
  await expect(page.locator("#estado-libro")).toHaveText("No se pudo leer roto.epub. Puede estar dañado.");
  await page.locator("#selector").setInputFiles(libro);
  await expect(page.locator("#progreso")).toContainText("%");
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("#estado-libro")).toBeHidden();
});

test("el aviso de versión cerrado no vuelve hasta la siguiente", async ({ page }) => {
  let version = "9.0.0";
  await page.route("https://api.github.com/**", r => r.fulfill({
    json: { tag_name: "v" + version, html_url: "https://example.com", draft: false, prerelease: false, assets: [] },
  }));
  await page.goto("/");
  await expect(page.locator("#aviso-texto")).toContainText("v9.0.0");
  await page.locator("#btn-cerrar-aviso").click();
  const respuesta = page.waitForResponse("https://api.github.com/**");
  await page.reload();
  await respuesta;
  await expect(page.locator("#aviso-version")).toBeHidden();
  version = "9.1.0";
  await page.reload();
  await expect(page.locator("#aviso-texto")).toContainText("v9.1.0");
});
