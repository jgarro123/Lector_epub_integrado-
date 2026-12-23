// «Saltar no es leer»: enlaces, notas al pie, índice, regla del pie y el camino de vuelta.
import { expect, test, type Page } from "@playwright/test";
import { abrir, cajon, guardado, guardadoQuieto, irACapitulo, paginaLimpia, seleccionar } from "./ayudas-cajon";
import { mostrarBarras } from "./barras";
import { crearDrive } from "./drive-simulado";

const volver = (page: Page) => page.locator("#btn-volver-salto");
const progreso = (page: Page) => page.locator("#progreso");

type VistaLibro = HTMLElement & {
  book: { sections: { createDocument(): Promise<Document> }[] };
  renderer: { getContents(): { doc: Document }[]; start: number; size: number };
};

// Añade al EPUB abierto una llamada de nota y su nota, tanto en la página dibujada como en
// el documento que se lee aparte. El archivo de prueba compartido no se modifica.
async function ponerEnlace(page: Page, { llamada, nota = "", epub = true }: { llamada: string; nota?: string; epub?: boolean }) {
  await page.locator("foliate-view").evaluate((el, { llamada, nota, epub }) => {
    const vista = el as VistaLibro;
    const tercera = vista.book.sections[2];
    const crear = tercera.createDocument.bind(tercera);
    tercera.createDocument = async () => {
      const doc = await crear();
      if (nota) {
        const caja = doc.createElement("aside");
        caja.id = "nota1";
        caja.innerHTML = nota;
        doc.body.append(caja);
      }
      return doc;
    };
    const { doc } = vista.renderer.getContents()[0];
    const enlace = doc.createElement("a");
    if (epub) enlace.setAttributeNS("http://www.idpf.org/2007/ops", "epub:type", "noteref");
    enlace.id = "llamada";
    enlace.textContent = llamada;
    // La sección 3 se nombra como en el índice, relativa a la que se está leyendo.
    const toc = (vista as unknown as { book: { toc: { href: string }[] } }).book.toc;
    enlace.setAttribute("href", toc[2].href.split("/").pop()!.replace(/#.*/, "") + (nota ? "#nota1" : ""));
    doc.querySelector("p")!.prepend(enlace);
  }, { llamada, nota, epub });
}

const pulsarEnlace = (page: Page) => page.locator("foliate-view").evaluate(el => {
  const { doc } = (el as VistaLibro).renderer.getContents()[0];
  doc.getElementById("llamada")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
});

test("una nota al pie se lee sobre la página, sin moverla ni traer código del EPUB", async ({ page }) => {
  await abrir(page);
  const antes = await guardadoQuieto(page);
  await ponerEnlace(page, {
    llamada: "[1]",
    nota: '<p><a href="#llamada">1</a> El molino existió <em>de verdad</em>.<img src="x" onerror="window.roto = 1"/></p>',
  });
  await pulsarEnlace(page);
  const texto = page.locator("#texto-nota-pie");
  await expect(texto).toContainText("El molino existió de verdad.");
  await expect(texto.locator("em")).toHaveText("de verdad");
  await expect(texto.locator("img, a")).toHaveCount(0);
  await expect(progreso(page)).toContainText("Capítulo 1");
  await expect(volver(page)).toBeHidden();
  expect(await guardado(page)).toEqual(antes);
  await page.keyboard.press("Escape");
  await expect(page.locator("#hoja-nota-pie")).toBeHidden();
});

test("los demás enlaces internos son saltos: no cuentan como lectura y se puede volver", async ({ page }) => {
  await abrir(page);
  const antes = await guardadoQuieto(page);
  await ponerEnlace(page, { llamada: "véase el capítulo tercero", epub: false });
  await pulsarEnlace(page);
  await expect(progreso(page)).toContainText("Capítulo 3");
  await expect(volver(page)).toBeVisible();
  expect(await guardado(page)).toEqual(antes);
  await volver(page).click();
  await expect(progreso(page)).toContainText("Capítulo 1");
  expect(await guardado(page)).toEqual(antes);
});

test("«Volver» sobrevive al pasar página, y recupera también el avance", async ({ page }) => {
  await abrir(page);
  const antes = await guardadoQuieto(page);
  await mostrarBarras(page);
  await page.locator("#regla-lectura").click();
  await page.locator("#lista-indice button", { hasText: "Capítulo 3" }).click();
  await expect(progreso(page)).toContainText("Capítulo 3");
  await paginaLimpia(page);
  await expect(volver(page)).toBeVisible(); // recién saltado, flota
  await page.keyboard.press("PageDown");
  await expect(volver(page)).toBeHidden();
  // Leer allí cuenta, como hasta ahora.
  await expect.poll(async () => (await guardado(page)).progreso.capitulo).toBe("Capítulo 3");
  await mostrarBarras(page);
  await expect(volver(page)).toBeVisible();
  await volver(page).click();
  await expect(progreso(page)).toContainText("Capítulo 1");
  await expect(volver(page)).toBeHidden();
  await expect.poll(async () => (await guardado(page)).progreso.capitulo).toBe("Capítulo 1");
  const despues = await guardado(page);
  expect(despues.progreso.cfi).toBeTruthy();
  expect(despues.progreso.porcentaje).toBe(antes.progreso.porcentaje);
});

test("«Quedarme aquí» olvida el camino y cuenta la página como lectura", async ({ page }) => {
  await abrir(page);
  await mostrarBarras(page);
  await page.locator("#regla-lectura").click();
  await page.locator("#lista-indice button", { hasText: "Capítulo 2" }).click();
  await expect(volver(page)).toBeVisible();
  await page.getByRole("button", { name: "Quedarme en esta página" }).click();
  await expect(page.locator("#volver-salto")).toBeHidden();
  await expect.poll(async () => (await guardado(page)).progreso.capitulo).toBe("Capítulo 2");
});

test("saltar adelante no destapa en la lupa lo que aún no se ha leído", async ({ page }) => {
  await abrir(page);
  const buscar = async () => {
    await page.keyboard.press("Control+f");
    await page.locator("#texto-busqueda").fill("parrafo");
    await page.locator("#texto-busqueda").press("Enter");
    await expect(page.locator("#resumen-busqueda")).toHaveText(/^\d+ coincidencias en 3 capítulos$/);
    const tapados = await page.locator(".resultado-busqueda[data-adelante]").count();
    await page.locator("#btn-cerrar-busqueda").click();
    return tapados;
  };
  const antes = await buscar();
  expect(antes).toBeGreaterThan(0);
  await mostrarBarras(page);
  await page.locator("#regla-lectura").click();
  await page.locator("#lista-indice button", { hasText: "Capítulo 3" }).click();
  await expect(progreso(page)).toContainText("Capítulo 3");
  expect(await buscar()).toBe(antes);
  // Con «Volver» guardado, el límite sigue en el sitio de partida.
  await page.keyboard.press("PageDown");
  await expect(volver(page)).toBeHidden();
  expect(await buscar()).toBe(antes);
  await mostrarBarras(page);
  await page.getByRole("button", { name: "Quedarme en esta página" }).click();
  expect(await buscar()).toBeLessThan(antes);
});

test("el índice señala el capítulo actual y se maneja con el teclado", async ({ page }) => {
  await abrir(page);
  await irACapitulo(page, 2);
  await mostrarBarras(page);
  await page.locator("#regla-lectura").press("Enter");
  await expect(page.locator("#lista-indice [aria-current]")).toHaveText("Capítulo 2");
  await expect(page.locator("#lista-indice [aria-current]")).toBeFocused();
  await expect(page.locator("#lista-indice li")).toHaveCount(3);
  await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#hoja-indice")).toBeHidden();
  await expect(volver(page)).toBeHidden();
});

test("arrastrar la regla enseña el capítulo, salta al soltar y se puede cancelar", async ({ page }) => {
  await abrir(page);
  const antes = await guardadoQuieto(page);
  await mostrarBarras(page);
  const { x, y, width, height } = (await page.locator("#regla-lectura").boundingBox())!;
  const medio = y + height / 2;
  const aviso = page.locator("#aviso-regla");

  // Alejarse de la regla antes de soltar es arrepentirse.
  await page.mouse.move(x + 20, medio);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.9, medio, { steps: 5 });
  await expect(aviso).toHaveText("Capítulo 3");
  // La regla recorta lo que sobresale: se mira que el rótulo esté de verdad encima de la página.
  expect(await aviso.evaluate(el => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return document.elementFromPoint(left + width / 2, top + height / 2) === el;
  })).toBe(true);
  await page.mouse.move(x + width * 0.9, medio - 200, { steps: 3 });
  await expect(aviso).toContainText("Suelta para quedarte");
  await page.mouse.up();
  await expect(aviso).toBeHidden();
  await expect(progreso(page)).toContainText("Capítulo 1");

  await page.mouse.move(x + 20, medio);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.9, medio, { steps: 5 });
  await page.mouse.up();
  await expect(progreso(page)).toContainText("Capítulo 3");
  await expect(page.locator("#hoja-indice")).toBeHidden(); // soltar no es tocar
  await expect(volver(page)).toBeVisible();
  expect(await guardado(page)).toEqual(antes);
});

test("la espina lleva al capítulo abierto", async ({ page }) => {
  await abrir(page);
  await irACapitulo(page, 2);
  await seleccionar(page);
  await page.locator("#colores-seleccion button").first().click();
  await irACapitulo(page, 1);
  await cajon(page);
  await page.locator("#btn-espina").click();
  await page.locator("#espina .vertebra-zona").nth(1).click();
  await page.getByRole("button", { name: "Ir al capítulo" }).click();
  await expect(page.locator("#espina")).toBeHidden();
  await expect(progreso(page)).toContainText("Capítulo 2");
  await expect(volver(page)).toBeVisible();
});

test("si otro dispositivo leyó más adelante, se ofrece ir allí y es un salto", async ({ page, context }) => {
  const drive = crearDrive();
  await drive.conectar(context);
  await abrir(page);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await page.locator("#sello-drive").click();
  await page.locator("#btn-conectar").click();
  // La ventana de Google carga la app entera otra vez: con el PC ocupado tarda más de 5 segundos.
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.", { timeout: 20_000 });
  await page.locator("#btn-cerrar-drive").click();
  await page.locator(".libro-abrir").click();
  await expect(progreso(page)).toContainText("Capítulo 1");
  await expect(page.locator("#aviso-avance")).toBeHidden();

  const cfi = await page.locator("foliate-view").evaluate(el =>
    (el as unknown as { getCFI(i: number): string }).getCFI(2));
  const propio = [...drive.archivos.values()].find(f => f.name.startsWith("progreso/"))!;
  const avance = JSON.parse(propio.contenido);
  avance.dispositivoId = "tablet";
  // Se leyó antes que lo de este PC: el progreso combinado no lo muestra y se perdería en silencio.
  Object.assign(avance.registros[0], { dispositivoId: "tablet", cfi, porcentaje: 80, capitulo: "Capítulo 3", leidoEn: "2026-01-02T10:00:00.000Z" });
  const equipo = [...drive.archivos.values()].find(f => f.name.startsWith("dispositivos/"))!;
  const ficha = JSON.parse(equipo.contenido);
  ficha.dispositivoId = "tablet";
  Object.assign(ficha.registros[0], { dispositivoId: "tablet", nombre: "Tablet Android", plataforma: "android" });
  drive.archivos.set("otra", { id: "otra", name: "progreso/tablet.json", modifiedTime: "n", contenido: JSON.stringify(avance) });
  drive.archivos.set("ficha", { id: "ficha", name: "dispositivos/tablet.json", modifiedTime: "n", contenido: JSON.stringify(ficha) });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));

  await expect(page.locator("#texto-avance")).toHaveText("En la tablet ibas en «Capítulo 3»");
  await expect(progreso(page)).toContainText("Capítulo 1"); // la página no se mueve sola
  await page.getByRole("button", { name: "Ir allí" }).click();
  await expect(progreso(page)).toContainText("Capítulo 3");
  await expect(volver(page)).toBeVisible();
  expect((await guardado(page)).progreso.capitulo).toBe("Capítulo 1");
  await volver(page).click();
  await expect(progreso(page)).toContainText("Capítulo 1");
  // Ya se contestó: no vuelve a preguntar por ese mismo avance.
  await page.reload();
  await expect(progreso(page)).toContainText("Capítulo 1");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#aviso-avance")).toBeHidden();
});
