import { test, expect, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { mostrarBarras } from "./barras";
import { crearDrive } from "./drive-simulado";
import type { Progreso, DiaDeLectura } from "../src/core/modelo";

const libro = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));
type Vista = HTMLElement & {
  goTo(index: number): Promise<unknown>;
  lastLocation: { range: Range; cfi: string };
};

async function abrir(page: Page) {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.locator("#selector").setInputFiles(libro);
  await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
}

async function irACapitulo(page: Page, numero: number) {
  await page.locator("foliate-view").evaluate(async (el, numero) => {
    await (el as Vista).goTo(numero - 1);
  }, numero);
  await expect(page.locator("#progreso")).toContainText("Capítulo " + numero);
}

async function seleccionar(page: Page) {
  await page.locator("foliate-view").evaluate(async el => {
    const doc = (el as Vista).lastLocation.range.startContainer.ownerDocument!;
    await doc.fonts.ready;
    const texto = doc.querySelector("p")!.firstChild!;
    const rango = doc.createRange();
    rango.setStart(texto, 0);
    rango.setEnd(texto, 42);
    const sel = doc.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(rango);
  });
  await expect(page.locator("#barra-seleccion")).toBeVisible();
}

async function cajon(page: Page, regla = false) {
  await mostrarBarras(page);
  await page.locator(regla ? "#regla-lectura" : "#btn-notas").click();
  await expect(page.locator("#hoja-cajon-libro")).toBeVisible();
}

// Verificamos los registros completos. Incluso una nueva fecha con el mismo porcentaje sería un avance falso.
async function guardado(page: Page) {
  return page.evaluate(() => new Promise<{ progreso: Progreso; dias: DiaDeLectura[] }>((resolve, reject) => {
    const db = indexedDB.open("mi-lector");
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const tx = db.result.transaction(["progreso", "lecturas"]);
      const p = tx.objectStore("progreso").getAll();
      const d = tx.objectStore("lecturas").getAll();
      tx.oncomplete = () => resolve({ progreso: p.result[0], dias: d.result });
      tx.onabort = () => reject(tx.error);
      db.result.close();
    };
  }));
}

test("la regla reúne todo, filtra y permite consultar sin perder el punto de lectura", async ({ page }) => {
  test.setTimeout(60000);
  await page.clock.setFixedTime(new Date("2026-01-10T17:00:00Z"));
  await abrir(page);
  await cajon(page);
  await expect(page.locator("#cajon-vacio")).toBeVisible();
  await expect(page.locator("#vista-cajon button").last()).toBeDisabled();
  await page.keyboard.press("Escape");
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

  const regla = page.getByRole("button", { name: "Ver todas tus marcas" });
  await expect(regla.locator(".regla-decena")).toHaveCount(9);
  await expect(regla.locator(".regla-marca")).toHaveCount(3);
  const actual = regla.locator(".regla-actual");
  const origen = await actual.getAttribute("style");
  await cajon(page, true);
  const filas = page.locator("#lista-cajon .marca-cajon");
  await expect(filas).toHaveCount(4);
  await expect(page.locator("#titulo-cajon-libro")).toHaveText("Libro de prueba (4)");
  await expect(page.locator(".capitulo-cajon h3")).toHaveText(["Capítulo 1", "Capítulo 2", "Cuaderno"]);
  await expect(filas.first().locator(".ficha-cita")).toContainText("Párrafo 1");
  await expect(filas.first().locator(".ficha-extracto")).toHaveCount(0);
  await expect(filas.last()).toContainText("Lo que queda del viaje");
  await page.locator('[data-orden="fecha"]').click();
  await expect(page.locator("#lista-cajon > ol time")).toHaveCount(4);
  await expect(page.locator(".capitulo-cajon")).toHaveCount(0);
  await page.locator('[data-orden="posicion"]').click();
  const marcadores = page.locator('.filtro-tipo[data-tipo="marcadores"]');
  await marcadores.click();
  await expect(filas).toHaveCount(1);
  await expect(filas).toHaveAttribute("data-tipo", "marcador");
  const buscar = page.locator("#buscar-cajon");
  await buscar.fill("BRUJULA");
  await expect(page.locator("#cajon-sin-resultados")).toBeVisible();
  await marcadores.click();
  await expect(filas).toHaveCount(1);
  await expect(filas.locator(".ficha-extracto")).toHaveText("El árbol y la brújula");
  const colores = page.locator(".filtro-color");
  await expect(colores).toHaveCount(2);
  await colores.first().click();
  await expect(filas).toHaveCount(0);
  await colores.last().click();
  await expect(filas).toHaveCount(1);
  await expect(page.locator(".regla-marca")).toHaveCount(3);

  const antes = await guardado(page);
  expect(antes.progreso.capitulo).toBe("Capítulo 1");
  expect(antes.dias).toHaveLength(1);
  await page.clock.setFixedTime(new Date("2026-01-11T17:00:00Z"));
  await filas.locator(".ficha-cajon").click();
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  await expect(page.locator("#globo-contenido strong")).toHaveText("brújula");
  await expect(page.locator(".regla-actual")).not.toHaveAttribute("style", origen!);
  expect(await guardado(page)).toEqual(antes);
  await page.locator("#btn-volver-salto").click();
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  await expect(page.locator("#btn-volver-salto")).toBeHidden();
  expect(await guardado(page)).toEqual(antes);

  await cajon(page);
  await page.locator(".ficha-cajon").filter({ hasText: "brújula" }).click();
  await expect(page.locator("#btn-volver-salto")).toBeVisible();
  await page.locator("#btn-cerrar-globo").click();
  expect(await guardado(page)).toEqual(antes);
  await page.keyboard.press("PageDown");
  await expect(page.locator("#btn-volver-salto")).toBeHidden();
  await expect.poll(async () => (await guardado(page)).dias.length).toBe(2);
  const despues = await guardado(page);
  expect(despues.progreso.capitulo).toBe("Capítulo 2");
  expect(despues.progreso.cfi).not.toBe(antes.progreso.cfi);
});

test("dos saltos guardan el primer origen, incluso al girar y al editar la nota de capítulo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page);
  await cajon(page);
  await page.locator("#btn-cajon-capitulo").click();
  await page.locator("#editor-capitulo").fill("Mi capítulo");
  await page.keyboard.press("Escape");
  await expect(page.locator(".regla-marca")).toHaveCount(1);
  await irACapitulo(page, 2);
  await page.locator("#esquina-pagina").click();
  await expect(page.locator(".regla-marca")).toHaveCount(2);
  await irACapitulo(page, 3);
  await cajon(page);
  const origen = await guardado(page);
  await page.locator('.marca-cajon[data-tipo="marcador"] button').click();
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  await expect(page.locator("#editor-nota")).toBeVisible();
  await page.locator("#btn-cerrar-globo").click();
  await cajon(page);
  await page.locator('.marca-cajon[data-tipo="nota_capitulo"] button').click();
  await expect(page.locator("#editor-capitulo")).toHaveValue("Mi capítulo");
  await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator("#btn-volver-salto")).toBeInViewport();
  await page.locator("#editor-capitulo").fill("Revisada");
  await page.locator("#btn-volver-salto").click();
  await expect(page.locator("#progreso")).toContainText("Capítulo 3");
  expect(await guardado(page)).toEqual(origen);
  await cajon(page);
  await expect(page.locator("#lista-cajon")).toContainText("Revisada");
  await page.keyboard.press("Escape");
  await expect(page.locator("#hoja-cajon-libro")).toBeHidden();
});

test("el cajón abierto recibe las marcas de otro dispositivo y conserva la búsqueda", async ({ page, context }) => {
  test.setTimeout(60000);
  const drive = crearDrive();
  await drive.conectar(context);
  await abrir(page);
  await seleccionar(page);
  await page.locator("#colores-seleccion button").first().click();
  await expect(page.locator(".regla-marca")).toHaveCount(1);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await page.locator("#sello-drive").click();
  await page.locator("#btn-conectar").click();
  await expect(page.locator("#btn-sincronizar")).toHaveText("Activar sincronización");
  await page.locator("#btn-sincronizar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.");
  await page.locator("#btn-cerrar-drive").click();
  await page.locator(".libro-abrir").click();
  await cajon(page);
  await page.locator("#buscar-cajon").fill("oceanO");
  await expect(page.locator("#cajon-sin-resultados")).toBeVisible();
  const copia = JSON.parse([...drive.archivos.values()].find(f => f.name.startsWith("notas/"))!.contenido);
  copia.dispositivoId = "tablet";
  const registro = copia.registros[0];
  registro.version++;
  registro.contenido = "El océano";
  registro.actualizadoEn = new Date().toISOString();
  drive.archivos.set("otra", {
    id: "otra", name: "notas/" + copia.libroId + "/tablet.json", modifiedTime: "nueva",
    contenido: JSON.stringify(copia),
  });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#lista-cajon .ficha-extracto")).toHaveText("El océano");
  await expect(page.locator(".regla-marca")).toHaveAttribute("data-con-nota", "true");
  await expect(page.locator("#buscar-cajon")).toHaveValue("oceanO");
});

test.describe("celular en horizontal", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 740, height: 360 } });

  test("la última página de un capítulo y el inicio del siguiente quedan en grupos distintos", async ({ page }) => {
    // Un enlace roto del índice no debe dejar el libro entero sin lector.
    await page.addInitScript(() => {
      void customElements.whenDefined("foliate-view").then(() => {
        const prototipo = customElements.get("foliate-view")!.prototype;
        const original = prototipo.init;
        prototipo.init = async function (...args: unknown[]) {
          await original.apply(this, args);
          const toc = this.book.toc;
          this.book.toc = [{ label: "Índice parcial", href: "%", subitems: [...toc, toc[0]] }];
        };
      });
    });
    await abrir(page);
    await page.locator("foliate-view").evaluate(async el => {
      const vista = el as Vista & { renderer: { goTo(d: { index: number; anchor: number }): Promise<void> } };
      await vista.renderer.goTo({ index: 0, anchor: 1 });
    });
    await page.locator("#esquina-pagina").tap();
    await expect(page.locator(".regla-marca")).toHaveCount(1);
    await irACapitulo(page, 2);
    await page.locator("#esquina-pagina").tap();
    await expect(page.locator(".regla-marca")).toHaveCount(2);
    await cajon(page, true);
    await expect(page.locator(".capitulo-cajon h3")).toHaveText(["Capítulo 1", "Capítulo 2"]);
    const hoja = page.locator("#hoja-cajon-libro");
    await hoja.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(page.locator("#btn-cerrar-cajon-libro")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".ficha-cajon").last()).toBeInViewport();
    await page.locator("#btn-cerrar-cajon-libro").tap();
    await expect(hoja).toBeHidden();
    await page.touchscreen.tap(370, 180);
    await expect(page.locator("#pie")).toBeHidden();
  });
});
