// La historia lectora, etapa 1 (docs/historia-lectora.md §7): todos los libros en una espina. Lo más
// delicado: abrir desde ella la espina de un libro no es leer, y no cambia nada de lo guardado.
import { expect, test, type Page } from "@playwright/test";
import { paginaLimpia } from "./ayudas-cajon";
import { abrirHistoria, historia, lugar, portada, rango, sembrarHistoria, todoLoGuardado } from "./ayudas-historia";
import { mostrarBarras } from "./barras";
import { crearDrive } from "./drive-simulado";

const espina = (page: Page) => page.locator("#espina");
const biblioteca = (page: Page) => expect(page.locator("body")).toHaveAttribute("data-vista", "biblioteca");
// Sin animaciones, lo que se mide es siempre la llegada.
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

/** Meses de lectura: dos libros a la vez, uno terminado, uno dejado y retomado, y medio año sin nada. */
const MESES = [
  { titulo: "El faro", leido: [12, 11, 10, 8, 7], conNotas: true, terminadoHace: 7 },
  { titulo: "La casa", leido: [9, 8, 5, 2], conNotas: true },
  { titulo: "El oficio", leido: [...rango(430, 391), ...rango(200, 171)], conNotas: true },
];

test("con unos días de lectura se ven sus libros, sus días y sus notas, sin una sola cifra de cuentas", async ({ page }) => {
  await sembrarHistoria(page, MESES.slice(0, 2));
  await abrirHistoria(page);
  const h = historia(page);
  await expect(h.locator(".cubierta")).toHaveCount(3); // los dos y el de prueba, leído hoy
  await expect(portada(page, "El faro")).toHaveAccessibleName(/«El faro».*: lo empezaste el .* y lo terminaste el .*Abrir su espina\./);
  await expect(portada(page, "El faro").locator(".titulo-libro")).toBeVisible();
  await expect(h.locator(".tramo-libro")).toHaveCount(3);
  await expect(h.locator(".tope")).toHaveCount(1); // solo uno está terminado
  await expect(h.locator(".barra").first()).toBeAttached();
  await expect(h.locator(".aqui")).toHaveText("Hoy");
  await expect(h.locator(".cabeza")).toContainText("El faro");
  await expect(h.locator(".pliegue")).toHaveCount(0);
  // Registrar no es mostrar: solo hay días y fechas.
  await expect(h).not.toContainText(/\d+ (libros|notas|días|minutos|páginas)|%/);
  // No cambia de pestaña: se abre encima, y al volver sigue la misma.
  await page.keyboard.press("Escape");
  await expect(h).toBeHidden();
  await expect(page.getByRole("tab", { name: "Libros" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#lista-libros")).toBeVisible();
});

test("se acerca por años y meses, salta los vacíos y «atrás» deshace el camino", async ({ page }) => {
  await sembrarHistoria(page, MESES);
  await abrirHistoria(page);
  const h = historia(page), donde = h.locator(".donde");
  await expect(portada(page, "El oficio").first()).toBeVisible();
  await expect(h.locator(".pliegue")).not.toHaveCount(0); // los meses sin libros, doblados
  const todo = await lugar(page);

  await h.locator("[data-periodo]").last().click();
  await expect(donde).toBeVisible();
  const cerca = await lugar(page);
  expect(parseFloat(cerca.ancho)).toBeGreaterThan(parseFloat(todo.ancho));
  const siguiente = h.locator('[data-paso="1"]'), anterior = h.locator('[data-paso="-1"]');
  await expect(siguiente).toHaveAttribute("aria-disabled", "true");
  const sitioDelBoton = await anterior.boundingBox();
  const nombres = new Set([await donde.textContent()]);
  while (await anterior.getAttribute("aria-disabled") === "false") {
    await anterior.click();
    nombres.add(await donde.textContent());
    // Siempre se llega a un rato con lecturas, y el botón no se mueve de debajo del dedo.
    await expect(h.locator(".tramo-libro").first()).toBeAttached();
    expect(await anterior.boundingBox()).toEqual(sitioDelBoton);
    await expect(anterior).toBeFocused();
    expect(nombres.size).toBeLessThan(12);
  }
  expect(nombres.size).toBeGreaterThan(1);
  await page.keyboard.press("Control+ArrowRight");
  await expect(anterior).toHaveAttribute("aria-disabled", "false");
  await page.keyboard.press("Escape");
  await expect.poll(() => lugar(page)).toEqual(todo);
  await expect(h).toBeVisible();

  // Las teclas valen también con el foco en una portada.
  await portada(page, "La casa").first().focus();
  await page.keyboard.press("+");
  await expect(donde).toBeVisible();
  await page.keyboard.press("0");
  await expect.poll(() => lugar(page)).toEqual(todo);
});

test("abrir la espina de un libro no suma lectura, no mueve la posición ni cambia nada guardado", async ({ page }) => {
  test.setTimeout(60000);
  await sembrarHistoria(page, MESES);
  await page.reload();
  await biblioteca(page);
  await abrirHistoria(page);
  for (const tecla of ["+", "+", "End"]) await page.keyboard.press(tecla);
  const casa = portada(page, "La casa");
  await expect(casa).toBeInViewport({ ratio: 1 });
  const antes = await todoLoGuardado(page), mirando = await lugar(page), libroId = await casa.getAttribute("data-libro");

  await casa.click();
  await expect(espina(page).locator(".pez")).toBeVisible();
  await expect(espina(page).locator(".titulo")).toHaveText("La casa");
  await expect(espina(page).locator(".barra-nota").first()).toBeAttached();
  await expect(espina(page).locator(".volver-cajon")).toHaveText("Historia");
  await espina(page).locator(".vertebra-zona").first().click();
  await expect(espina(page).locator(".titulo-cap")).toBeVisible();
  await espina(page).locator('[data-paso="1"]').click();
  await expect(espina(page).locator(".titulo-cap")).toContainText("II");
  await page.keyboard.press("Escape");
  await expect(espina(page).locator(".pez")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(espina(page)).toBeHidden();
  await biblioteca(page);

  // El mismo punto y acercamiento, con el foco en su portada, y el libro cerrado.
  await expect(historia(page)).toBeVisible();
  expect(await lugar(page)).toEqual(mirando);
  await expect(historia(page).locator(`.cubierta[data-libro="${libroId}"]:focus`)).toHaveCount(1);
  await expect(page.locator("foliate-view")).toHaveCount(0);
  expect(await todoLoGuardado(page)).toEqual(antes);
  // Al recargar se empieza en la biblioteca: el libro que se reabre tampoco cambió.
  await page.reload();
  await biblioteca(page);
});

test("con Drive conectado, mirar la espina no envía nada", async ({ page, context }) => {
  test.setTimeout(75000);
  const drive = crearDrive();
  await drive.conectar(context);
  await sembrarHistoria(page, MESES.slice(0, 2), { relojDeVerdad: true });
  await page.locator("#sello-drive").click();
  await page.locator("#btn-conectar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.", { timeout: 15_000 });
  await page.locator("#btn-cerrar-drive").click();
  await todoLoGuardado(page);
  // El archivo de cada dispositivo sí cambia en cada sincronización: dice cuándo fue la última vez.
  const enDrive = () => [...drive.archivos.values()].filter(a => !a.name.startsWith("dispositivos/"))
    .map(({ name, modifiedTime }) => [name, modifiedTime]);
  const antes = enDrive(), subidas = drive.subidas(), avances = drive.avances.length;
  const pendientes = async () => (await todoLoGuardado(page)).datos.filter(d => String((d as [string])[0]).startsWith("pendiente:"));
  const enCola = await pendientes();

  await abrirHistoria(page);
  await historia(page).locator(".cubierta", { hasText: "La casa" }).click();
  await expect(espina(page).locator(".pez")).toBeVisible();
  await espina(page).locator(".volver-cajon").click();
  await expect(historia(page).locator(".cubierta:focus")).toHaveCount(1);
  await historia(page).locator(".volver-cajon").click();
  await expect(historia(page)).toBeHidden();
  expect(await pendientes()).toEqual(enCola);
  // Sincronizar después tampoco encuentra nada nuevo que mandar.
  await page.locator("#sello-drive").click();
  await page.locator("#btn-sincronizar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.", { timeout: 15_000 });
  expect(enDrive()).toEqual(antes);
  expect([drive.subidas(), drive.avances.length]).toEqual([subidas, avances]);
});

test("de la espina a un pasaje: se ve en su página sin contar como lectura, y al pasar página ya es leer", async ({ page }) => {
  test.setTimeout(60000);
  await sembrarHistoria(page, MESES.slice(0, 2));
  await abrirHistoria(page);
  const antes = await todoLoGuardado(page);
  await portada(page, "La casa").click();
  await espina(page).locator(".vertebra-zona").nth(1).click();
  await espina(page).locator("[data-ir-capitulo]").click();
  await expect(espina(page)).toBeHidden();
  await expect(historia(page)).toBeHidden();
  await expect(page.locator("#titulo-libro")).toHaveText("La casa");
  await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  expect(await todoLoGuardado(page)).toEqual(antes);

  await paginaLimpia(page);
  await page.keyboard.press("PageDown");
  await expect.poll(async () => (await todoLoGuardado(page)).progreso.length).toBe((antes.progreso as unknown[]).length + 1);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await biblioteca(page);
  await expect(historia(page)).toBeHidden();
});

test("volver mientras el libro se abre lo cancela, y se puede abrir otro", async ({ page }) => {
  await sembrarHistoria(page, MESES.slice(0, 2));
  // Al mostrarse, la biblioteca elige la nota del día y la anota. Aquí, antes de mirar lo guardado.
  await page.reload();
  await biblioteca(page);
  await abrirHistoria(page);
  const antes = await todoLoGuardado(page);
  // El primer libro tarda en abrirse.
  await page.evaluate(() => {
    const vista = customElements.get("foliate-view")!.prototype as { init(...args: unknown[]): Promise<void> };
    const init = vista.init;
    vista.init = async function (...args) {
      vista.init = init;
      await new Promise(r => setTimeout(r, 800));
      return init.apply(this, args);
    };
  });
  await portada(page, "La casa").click();
  await expect(historia(page).locator(".aviso-historia")).toHaveText("Abriendo la espina de «La casa»…");
  await page.keyboard.press("Escape");
  await expect(historia(page).locator(".aviso-historia")).toHaveCount(0);
  await page.waitForTimeout(1000); // lo que se canceló termina de abrirse y no debe aparecer
  await expect(historia(page)).toBeVisible();
  await biblioteca(page);
  await expect(espina(page)).toBeHidden();
  await portada(page, "El faro").click();
  await expect(espina(page).locator(".titulo")).toHaveText("El faro");
  await page.keyboard.press("Escape");
  await biblioteca(page);
  expect(await todoLoGuardado(page)).toEqual(antes);
});

test("un libro quitado conserva su nombre y otro del que no queda nada sale sin inventárselo", async ({ page }) => {
  await sembrarHistoria(page, [MESES[0], { titulo: "", leido: [6, 5, 4], sinFicha: true, conNotas: true }]);
  await page.reload();
  await biblioteca(page);
  await page.locator('.libro:has-text("El faro") .btn-info-libro').click();
  const quitar = page.locator("#btn-quitar-libro");
  await quitar.click();
  await expect(quitar).toContainText("¿Quitar de este dispositivo?");
  await quitar.click();
  await expect(page.locator('.libro:has-text("El faro")')).toHaveCount(0);

  await abrirHistoria(page);
  const h = historia(page), aviso = h.locator(".aviso-historia");
  await expect(h.locator(".quitada")).toHaveCount(2);
  await expect(portada(page, "El faro")).toHaveAccessibleName(/«El faro».*Ya no está en tu biblioteca\./);
  await portada(page, "El faro").click();
  await expect(aviso).toContainText("Vuelve a añadirlo");
  await expect(espina(page)).toBeHidden();
  // El primer Esc quita el aviso; el segundo, la historia.
  await page.keyboard.press("Escape");
  await expect(aviso).toHaveCount(0);
  await expect(h).toBeVisible();
  const neutro = h.locator(".quitada", { hasText: "Un libro que ya no está aquí" });
  await expect(neutro.locator(".sin-portada")).toHaveText("");
  await neutro.click();
  await expect(aviso).toContainText("Lo que escribiste en él sigue guardado");
});

test("un libro quitado con una versión anterior recupera su nombre aunque la historia ya esté abierta", async ({ page }) => {
  await sembrarHistoria(page, [{ titulo: "", leido: [6, 5, 4], sinFicha: true }]);
  await abrirHistoria(page);
  await expect(portada(page, "Un libro que ya no está aquí")).toBeVisible();
  // Entonces no se guardaba cuál era, pero su ficha llegó a Drive y hay una copia aquí.
  const libroId = "1".repeat(64);
  await page.evaluate(libroId => new Promise<void>((listo, fallo) => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction("datos", "readwrite"), datos = tx.objectStore("datos"), fecha = "2026-12-01T12:00:00.000Z";
      const registros = [{ libroId, titulo: "El faro", autor: "Ana", color: "#2f4b66", nombreArchivo: "faro.epub", tamano: 9, anadidoEn: fecha, schemaVersion: 1 }];
      datos.put(libroId, "quitado:" + libroId);
      datos.put({ conflictos: [], ultima: fecha, copias: [{ id: "x", modifiedTime: "1", ruta: "biblioteca/tablet.json",
        archivo: { schemaVersion: 1, tipo: "biblioteca", dispositivoId: "tablet", escritoEn: fecha, registros } }] }, "estado-sync");
      tx.oncomplete = () => { bd.result.close(); listo(); };
      tx.onabort = () => fallo(tx.error);
    };
  }), libroId);
  await page.reload();
  await page.getByRole("tab", { name: "Historia" }).click(); // sin esperar a que termine de arrancar
  await expect(portada(page, "El faro")).toHaveAccessibleName(/«El faro», de Ana: lo empezaste .*Ya no está en tu biblioteca\./);
});

test("señalar una portada destaca su libro y se suelta al mover, al acercar y al volver", async ({ page }) => {
  await sembrarHistoria(page, MESES.slice(0, 2));
  await abrirHistoria(page);
  const h = historia(page), suaves = h.locator(".lejano"), casa = portada(page, "La casa");
  const { x, y, width, height } = (await casa.boundingBox())!;
  await page.mouse.move(x + 4, y + 4);
  await page.mouse.move(x + width / 3, y + height / 2);
  await expect(suaves).not.toHaveCount(0);
  await page.keyboard.press("+");
  await expect(suaves).toHaveCount(0);
  await page.keyboard.press("0");
  await page.mouse.move(x + 6, y + 6);
  await expect(suaves).not.toHaveCount(0);
  await casa.click();
  await expect(espina(page).locator(".pez")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(h.locator(".cubierta:focus")).toHaveCount(1);
  await expect(suaves).toHaveCount(0);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("+");
    await expect(suaves).toHaveCount(0);
  }
});

test("sin nada leído, la historia cuenta lo que será", async ({ page }) => {
  await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
  await page.goto("/");
  await page.getByRole("tab", { name: "Historia" }).click();
  await expect(historia(page).locator(".vacio-msg")).toContainText("Tu historia crece con lo que leas");
  await historia(page).locator(".volver-cajon").click();
  await expect(historia(page)).toBeHidden();
});

for (const [nombre, width, height] of [["teléfono de pie", 390, 780], ["teléfono tumbado", 844, 390], ["tablet", 1280, 800]] as const) {
  test(`en ${nombre}, las portadas se tocan bien, no se pisan ni se salen`, async ({ page }, info) => {
    await sembrarHistoria(page, MESES);
    await page.setViewportSize({ width, height });
    await abrirHistoria(page);
    const h = historia(page);
    await expect(h.locator(".pantalla")).toHaveCSS("transform", height > width ? `matrix(0, 1, -1, 0, ${width}, 0)` : "none");
    for (const tecla of ["", "+", "+", "+"]) {
      if (tecla) await page.keyboard.press(tecla);
      const cajas = await h.locator(".cubierta").evaluateAll(els => els.map(el => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return { left, right, top, bottom };
      }));
      cajas.forEach((a, i) => {
        expect(Math.min(a.right - a.left, a.bottom - a.top)).toBeGreaterThanOrEqual(47.9);
        for (const b of cajas.slice(i + 1)) {
          expect(a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5).toBe(false);
        }
      });
    }
    await page.screenshot({ path: info.outputPath("historia.png") });
    // Al girar se sigue mirando el mismo rato.
    const donde = await h.locator(".donde").textContent();
    await page.setViewportSize({ width: height, height: width });
    await expect(h.locator(".pantalla")).toHaveCSS("transform", width > height ? `matrix(0, 1, -1, 0, ${height}, 0)` : "none");
    await expect(h.locator(".donde")).toHaveText(donde!);
  });
}
