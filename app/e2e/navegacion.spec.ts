import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { crearDrive } from "./drive-simulado";
import { mostrarBarras } from "./barras";

const libro = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));
type Vista = HTMLElement & {
  lastLocation: { cfi: string; range: Range };
  renderer: { page: number; start: number; size: number; getContents(): { doc: Document; overlayer: { element: SVGElement } }[] };
};

async function abrir(page: Page) {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(libro);
  await expect(page.locator("#esquina-pagina")).toBeEnabled();
  await page.locator("foliate-view").evaluate(async el => {
    await (el as Vista).renderer.getContents()[0].doc.fonts.ready;
  });
}

// Mientras la página se desliza todavía no está en ninguna de las dos.
const numero = (page: Page) => page.locator("foliate-view").evaluate(el => {
  const { page, start, size } = (el as Vista).renderer;
  return Math.abs(start / size - page) < 0.01 ? page : -1;
});

async function deslizar(page: Page, hacia: "adelante" | "atrás") {
  const sesion = await page.context().newCDPSession(page);
  const x = hacia === "adelante" ? 335 : 55;
  const paso = hacia === "adelante" ? -35 : 35;
  try {
    await sesion.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: 400 }] });
    for (let i = 1; i <= 8; i++) {
      await sesion.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x: x + i * paso, y: 400 }],
      });
    }
    await sesion.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await sesion.detach();
  }
}

test.describe("lectura táctil", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("tocar los lados no pasa página, deslizar sí y el centro alterna las barras", async ({ page }) => {
    await abrir(page);
    const barra = page.locator("#barra");
    const pie = page.locator("#pie");
    const caja = await page.locator("foliate-view").boundingBox();
    await expect(barra).toBeHidden();
    await expect(pie).toBeHidden();
    await page.touchscreen.tap(195, 400);
    await expect(barra).toBeVisible();
    await expect(pie).toBeVisible();
    await expect(page.locator("#btn-buscar")).toBeEnabled();
    await expect(page.locator("#btn-buscar")).toHaveAccessibleName("Buscar en el libro");
    expect(await page.locator("foliate-view").boundingBox()).toEqual(caja);
    await page.touchscreen.tap(195, 400);
    await expect(barra).toBeHidden({ timeout: 1500 });
    await page.touchscreen.tap(195, 400);
    await expect(barra).toBeVisible();
    await page.touchscreen.tap(360, 400);
    await expect(barra).toBeVisible();
    expect(await numero(page)).toBe(1);
    await deslizar(page, "adelante");
    await expect.poll(() => numero(page)).toBe(2);
    await expect(barra).toBeHidden();
    await expect(pie).toBeHidden();
    await page.touchscreen.tap(35, 400);
    await page.touchscreen.tap(360, 400);
    expect(await numero(page)).toBe(2);
    await expect(barra).toBeHidden();
    await deslizar(page, "atrás");
    await expect.poll(() => numero(page)).toBe(1);
  });

  test("la esquina recuerda su página y el segundo toque quita un marcador vacío de forma lógica", async ({ page }) => {
    await abrir(page);
    const esquina = page.locator("#esquina-pagina");
    await expect(esquina).not.toHaveAttribute("data-doblada");
    await page.touchscreen.tap(370, 20);
    await expect(esquina).toHaveAttribute("data-doblada");
    await deslizar(page, "adelante");
    await expect.poll(() => numero(page)).toBe(2);
    await expect(esquina).not.toHaveAttribute("data-doblada");
    await deslizar(page, "atrás");
    await expect.poll(() => numero(page)).toBe(1);
    await expect(esquina).toHaveAttribute("data-doblada");
    await esquina.tap();
    await expect(esquina).not.toHaveAttribute("data-doblada");
    const notas = await page.evaluate(() => new Promise(resolve => {
      const db = indexedDB.open("mi-lector");
      db.onsuccess = () => {
        const q = db.result.transaction("notas").objectStore("notas").getAll();
        q.onsuccess = () => { db.result.close(); resolve(q.result); };
      };
    }));
    expect(notas).toMatchObject([{ tipo: "marcador", borrado: true }]);
  });

  test("un toque lateral conserva la página durante y después de la selección", async ({ page }) => {
    await abrir(page);
    await page.locator("foliate-view").evaluate(el => {
      const { doc } = (el as Vista).renderer.getContents()[0];
      const rango = doc.createRange();
      rango.selectNodeContents(doc.querySelector("p")!);
      const seleccion = doc.getSelection()!;
      seleccion.removeAllRanges();
      seleccion.addRange(rango);
    });
    await expect(page.locator("#barra-seleccion")).toBeVisible();
    await page.touchscreen.tap(350, 420);
    expect(await numero(page)).toBe(1);
    await expect(page.locator("#barra")).toBeHidden();
    // Chromium puede mantener la selección si el toque cae dentro del pasaje.
    await page.keyboard.press("Escape");
    await expect(page.locator("#barra-seleccion")).toBeHidden();
    expect(await numero(page)).toBe(1);
    await page.touchscreen.tap(350, 420);
    expect(await numero(page)).toBe(1);
    await deslizar(page, "adelante");
    await expect.poll(() => numero(page)).toBe(2);
  });

  test("en la segunda página tocar el subrayado de la izquierda abre su globo", async ({ page }) => {
    await abrir(page);
    await deslizar(page, "adelante");
    await expect.poll(() => numero(page)).toBe(2);
    const vista = page.locator("foliate-view");
    await vista.evaluate(el => {
      const r = (el as Vista).lastLocation.range.cloneRange();
      r.setEnd(r.startContainer, r.startOffset + 16);
      const seleccion = r.startContainer.ownerDocument!.getSelection()!;
      seleccion.removeAllRanges();
      seleccion.addRange(r);
    });
    await page.locator("#colores-seleccion button").first().tap();
    await expect(page.locator("#barra-seleccion")).toBeHidden();
    const punto = await vista.evaluate(el => {
      const { overlayer } = (el as Vista).renderer.getContents()[0];
      const rect = Array.from(overlayer.element.querySelectorAll("rect"), e => e.getBoundingClientRect())
        .find(r => r.width > 5 && r.left > 0 && r.left < innerWidth / 3)!;
      return { x: rect.left + 3, y: rect.top + rect.height / 2 };
    });
    await page.touchscreen.tap(punto.x, punto.y);
    await expect(page.locator("#globo-nota")).toBeVisible();
    expect(await numero(page)).toBe(2);
  });
});

test("las barras no se esconden solas: solo con el toque central o al pasar página", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.clock.install();
  await abrir(page);
  await expect(page.locator("#barra")).toBeHidden();
  await mostrarBarras(page);
  await page.clock.fastForward(60_000);
  await expect(page.locator("#barra")).toBeVisible();
  // Aa sigue en su sitio: antes, un toque tardío caía en la esquina y marcaba la página.
  await page.locator("#btn-aa").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#panel-pagina")).toBeHidden();
  await page.clock.fastForward(60_000);
  await expect(page.locator("#barra")).toBeVisible();
  await page.mouse.click(336, 400);
  await expect(page.locator("#barra")).toBeHidden();
  await mostrarBarras(page);
  await page.locator("#btn-siguiente").click();
  await expect(page.locator("#barra")).toBeHidden();
});

test("Aa y las notas comparten la posición al girar, y Esc guarda antes de cerrar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrir(page);
  await mostrarBarras(page);
  await page.locator("#btn-aa").click();
  const panel = page.locator("#panel-pagina");
  await expect(page.locator("body")).toHaveAttribute("data-hojas", "lateral");
  await expect(panel).toBeVisible();
  const caja = (await panel.boundingBox())!;
  expect(caja.x).toBeGreaterThan(640);
  expect(caja.x + caja.width).toBe(1280);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("body")).toHaveAttribute("data-hojas", "abajo");
  await expect.poll(async () => {
    const r = (await panel.boundingBox())!;
    return r.y + r.height;
  }).toBe(844);
  await page.locator("#btn-notas").click();
  await page.locator("#btn-cajon-capitulo").click();
  await expect(panel).toBeHidden();
  const editor = page.locator("#editor-capitulo");
  // Antes de tener el foco, la «n» sería el atajo del cajón.
  await expect(editor).toBeFocused();
  await editor.pressSequentially("Una nota");
  await editor.press("PageDown");
  await editor.press("ArrowRight");
  expect(await numero(page)).toBe(1);
  await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  // Se abrió desde el cajón: el primer Esc vuelve a él y el segundo lo cierra.
  await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
  await page.locator("#btn-cajon-capitulo").click();
  await expect(editor).toHaveValue("Una nota");
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator(".hoja:visible")).toHaveCount(0);
});

test("con el foco en el EPUB funcionan los atajos y un enlace tiene prioridad sobre la zona", async ({ page }) => {
  await abrir(page);
  await page.mouse.click(480, 320);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => numero(page)).toBe(2);
  await page.keyboard.press("PageUp");
  await expect.poll(() => numero(page)).toBe(1);
  await page.keyboard.press("PageDown");
  await expect.poll(() => numero(page)).toBe(2);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => numero(page)).toBe(1);
  await page.keyboard.press("n");
  await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
  const enlaces = await page.locator("foliate-view").evaluate(el => {
    const { doc } = (el as Vista).renderer.getContents()[0];
    const enlace = doc.createElement("a");
    enlace.href = "#destino";
    doc.body.append(enlace);
    let recibidos = 0;
    el.addEventListener("link", ev => { ev.preventDefault(); recibidos++; }, { once: true });
    enlace.dispatchEvent(new MouseEvent("click", { clientX: 900, bubbles: true, cancelable: true }));
    return recibidos;
  });
  expect(enlaces).toBe(1);
  expect(await numero(page)).toBe(1);
});

test("si falla la apertura no se queda atrapado en el lector sin barras", async ({ page }) => {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.evaluate(() => {
    customElements.get("foliate-view")!.prototype.open = async () => { throw new Error("EPUB de prueba dañado"); };
  });
  await page.locator("#selector").setInputFiles(libro);
  await expect(page.locator("#estado-libro")).toHaveText("No se pudo abrir el libro.");
  await expect(page.locator("#btn-abrir")).toBeVisible();
  await page.reload();
  await expect(page.locator(".libro-abrir")).toBeVisible();
});

test("la pestaña Notas espera a tener contenido, aunque fuera la última elegida", async ({ page }) => {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.addInitScript(() => localStorage.setItem("mi-lector.pestana", "pestana-notas"));
  await page.goto("/");
  await expect(page.getByRole("tab")).toHaveText(["Libros"]);
  await expect(page.locator("#biblioteca")).toBeVisible();
  await expect(page.locator("#vista-notas")).toBeHidden();
});

// El mecanismo ya está listo para la tarea 010, que solo tendrá que quitar `hidden`.
test("el fichero conserva la pestaña al reabrir y al volver del libro", async ({ page }) => {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.route(/localhost:\d+\/$/, async ruta => {
    const respuesta = await ruta.fetch();
    await ruta.fulfill({ response: respuesta, body: (await respuesta.text()).replace('tabindex="-1" hidden>', 'tabindex="-1">') });
  });
  await page.goto("/");
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveText(["Libros", "Notas"]);
  await expect(page.getByRole("button", { name: "Añadir libro" })).toHaveText("+");
  await tabs.last().click();
  await expect(page.locator("#vista-notas")).toHaveText("Pronto");
  await expect(page.locator("#biblioteca")).toBeHidden();
  await page.reload();
  await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
  await page.locator("#selector").setInputFiles(libro);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("#vista-notas")).toBeVisible();
  await tabs.last().press("ArrowLeft");
  await expect(tabs.first()).toBeFocused();
  await expect(page.locator(".libro-abrir")).toBeVisible();
});

test("el sello abre Drive y refleja la activación, los avisos y la pérdida de red", async ({ page, context }) => {
  const drive = crearDrive();
  await drive.conectar(context);
  await page.goto("/");
  const sello = page.locator("#sello-drive");
  await expect(sello).toHaveAttribute("data-estado", "sin-conexion");
  await sello.click();
  await page.locator("#btn-conectar").click();
  // Conectar ya activa la sincronización.
  await expect(sello).toHaveAttribute("data-estado", "al-dia");
  let soltar!: () => void;
  const espera = new Promise<void>(resolver => { soltar = resolver; });
  await page.route("**/drive/v3/about?*", async ruta => {
    await espera;
    await ruta.fallback();
  });
  await page.locator("#btn-sincronizar").click();
  try {
    await expect(sello).toHaveAttribute("data-estado", "sincronizando");
  } finally {
    soltar();
  }
  await expect(sello).toHaveAttribute("data-estado", "al-dia");
  drive.archivos.set("roto", { id: "roto", name: "notas/otro/claude.json", modifiedTime: "1", contenido: "{" });
  await page.locator("#btn-sincronizar").click();
  await expect(sello).toHaveAttribute("data-estado", "revisar");
  await expect(page.locator("#drive-avisos")).toContainText("JSON");
  await context.setOffline(true);
  await expect(sello).toHaveAttribute("data-estado", "sin-conexion");
});
