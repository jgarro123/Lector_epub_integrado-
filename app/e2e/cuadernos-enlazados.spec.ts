// Una nota puede vivir en su pasaje, en el cuaderno del capítulo o en el del libro. El enlace lleva
// de un lado al otro, para lo tecleado y para lo escrito a mano (docs/cuadernos-enlazados.md).
import { test, expect, type Page } from "@playwright/test";
import { abrir, cajon, guardado, guardadoQuieto, irACapitulo, paginaLimpia, seleccionar, type Vista } from "./ayudas-cajon";
import { darForma, enLasNotas, escribir, simulada, simularLasNotas, TABLET, volver } from "./ayudas-lasnotas";
import type { Nota } from "../src/core/notas";

const globo = (page: Page) => page.locator("#globo-nota");
const destino = (page: Page, cual: "suelta" | "capitulo" | "libro") => page.locator(`#destinos-nota [data-destino="${cual}"]`);
const editor = (page: Page) => page.locator("#editor-nota");
const lapiz = (page: Page) => globo(page).locator(".btn-lapiz");
const pedidas = async (page: Page) => (await simulada(page))?.pedidas ?? [];

async function notaNueva(page: Page) {
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await expect(globo(page)).toBeVisible();
}

/** Las notas guardadas que no están borradas. */
const guardadas = (page: Page) => page.evaluate(() => new Promise<Nota[]>((listo, fallo) => {
  const bd = indexedDB.open("mi-lector");
  bd.onsuccess = () => {
    const todas = bd.result.transaction("notas").objectStore("notas").getAll();
    bd.result.close();
    todas.onsuccess = () => listo((todas.result as Nota[]).filter(n => !n.borrado));
    todas.onerror = () => fallo(todas.error);
  };
}));
/** Dónde está cada texto: «subrayado», «capitulo» o «libro». */
const textos = async (page: Page) => (await guardadas(page)).filter(n => n.contenido)
  .map(n => (n.tipo === "nota_libro" ? n.capituloCfi ? "capitulo" : "libro" : n.tipo) + ": " + n.contenido).sort();

/**
 * Una base de datos que no contesta hasta que se la suelta. Así lo tecleado mientras se guarda cae
 * siempre dentro de la espera, vaya el equipo rápido o lento.
 */
async function retenerBD(page: Page) {
  await page.evaluate(() => {
    const propio = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "onsuccess")!;
    const estado = { esperando: 0, soltar: () => {} };
    const suelta = new Promise<void>(listo => { estado.soltar = listo; });
    Object.assign(window, { retenida: estado });
    Object.defineProperty(IDBOpenDBRequest.prototype, "onsuccess", {
      configurable: true,
      set(this: IDBOpenDBRequest, atender: (ev: Event) => void) {
        propio.set!.call(this, (ev: Event) => {
          estado.esperando++;
          void suelta.then(() => atender.call(this, ev));
        });
      },
    });
  });
  const retenida = () => page.evaluate(() => (window as unknown as { retenida: { esperando: number } }).retenida.esperando);
  return {
    /** Ya hay algo esperando para leer o guardar. */
    esperar: () => expect.poll(retenida).toBeGreaterThan(0),
    soltar: () => page.evaluate(() => {
      delete (IDBOpenDBRequest.prototype as { onsuccess?: unknown }).onsuccess;
      (window as unknown as { retenida: { soltar(): void } }).retenida.soltar();
    }),
  };
}

const tocarMarca = (page: Page) => page.locator("foliate-view").evaluate(async el => {
  const doc = (el as Vista).lastLocation.range.startContainer.ownerDocument!;
  await doc.fonts.ready;
  const rango = doc.createRange();
  const texto = doc.querySelector("p")!.firstChild!;
  rango.setStart(texto, 4);
  rango.setEnd(texto, 7);
  const r = rango.getBoundingClientRect();
  const punto = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true };
  doc.elementFromPoint(punto.clientX, punto.clientY)!.dispatchEvent(new MouseEvent("click", punto));
});

test.describe("lo tecleado", () => {
  test.beforeEach(({ page }) => abrir(page));

  test("cambiar de destino se lleva el texto, y el último usado se propone en la siguiente", async ({ page }) => {
    await notaNueva(page);
    await expect(destino(page, "suelta")).toHaveAttribute("aria-pressed", "true");
    await editor(page).fill("Mi idea");
    await destino(page, "capitulo").click();
    await expect.poll(() => textos(page)).toEqual(["capitulo: Mi idea"]);
    await expect(editor(page)).toHaveValue("Mi idea");
    await expect(editor(page)).toBeFocused();
    await destino(page, "libro").click();
    await expect.poll(() => textos(page)).toEqual(["libro: Mi idea"]);
    await expect(destino(page, "libro")).toHaveAttribute("data-con-nota", "");
    await expect(destino(page, "capitulo")).not.toHaveAttribute("data-con-nota", "");

    await paginaLimpia(page);
    await irACapitulo(page, 2);
    await notaNueva(page);
    await expect(destino(page, "libro")).toHaveAttribute("aria-pressed", "true");
    // Elegir un cuaderno y no escribir nada no deja una entrada en blanco.
    await paginaLimpia(page);
    expect((await guardadas(page)).filter(n => n.tipo === "nota_libro")).toHaveLength(1);
  });

  test("lo tecleado mientras se cambia de destino queda en el nuevo", async ({ page }) => {
    await notaNueva(page);
    let bd = await retenerBD(page);
    await destino(page, "libro").click();
    await bd.esperar();
    await editor(page).fill("Primeras letras");
    await bd.soltar();
    await expect(destino(page, "libro")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => textos(page)).toEqual(["libro: Primeras letras"]);
    await expect(editor(page)).toHaveValue("Primeras letras");

    // También si ya había texto: se muda, y las letras nuevas van con él.
    bd = await retenerBD(page);
    await destino(page, "capitulo").click();
    await bd.esperar();
    await editor(page).fill("Primeras letras y más");
    await bd.soltar();
    await expect.poll(() => textos(page)).toEqual(["capitulo: Primeras letras y más"]);
    await expect(editor(page)).toHaveValue("Primeras letras y más");
  });

  test("con texto en los dos sitios, lo tecleado durante el cambio no pisa ninguno", async ({ page }) => {
    await notaNueva(page);
    await destino(page, "libro").click();
    await editor(page).fill("En el libro");
    await expect.poll(() => textos(page)).toEqual(["libro: En el libro"]);
    // El texto del subrayado llegó de otro dispositivo.
    const [subrayado] = (await guardadas(page)).filter(n => n.tipo === "subrayado");
    await page.evaluate(nota => new Promise<void>(listo => {
      const bd = indexedDB.open("mi-lector");
      bd.onsuccess = () => {
        const tx = bd.result.transaction("notas", "readwrite");
        tx.objectStore("notas").put(nota);
        tx.oncomplete = () => { bd.result.close(); listo(); };
      };
    }), { ...subrayado, contenido: "Suelto" });
    await page.reload();
    await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
    await tocarMarca(page);
    await page.locator("#globo-contenido").click();
    await expect(editor(page)).toHaveValue("En el libro");

    // Nada se muda: esas letras son del texto que se estaba corrigiendo.
    let bd = await retenerBD(page);
    await destino(page, "suelta").click();
    await bd.esperar();
    await editor(page).fill("En el libro, y más");
    await bd.soltar();
    await expect(destino(page, "suelta")).toHaveAttribute("aria-pressed", "true");
    await expect(editor(page)).toHaveValue("Suelto");
    expect(await textos(page)).toEqual(["libro: En el libro, y más", "subrayado: Suelto"]);

    // Desde un sitio en blanco, lo tecleado es para el destino y se añade a lo que tenía.
    await editor(page).fill("");
    await expect.poll(() => textos(page)).toEqual(["libro: En el libro, y más"]);
    bd = await retenerBD(page);
    await destino(page, "libro").click();
    await bd.esperar();
    await editor(page).fill("Otra idea");
    await bd.soltar();
    await expect.poll(() => textos(page)).toEqual(["libro: En el libro, y más\n\nOtra idea"]);
  });

  test("lo tecleado mientras se cierra la nota también se guarda", async ({ page }) => {
    await notaNueva(page);
    const bd = await retenerBD(page);
    await editor(page).fill("Una idea");
    await page.locator("#btn-cerrar-globo").click();
    await bd.esperar();
    await editor(page).fill("Una idea entera");
    await bd.soltar();
    await expect(globo(page)).toBeHidden();
    expect(await textos(page)).toEqual(["subrayado: Una idea entera"]);
  });

  test("si no se puede guardar, el texto sigue en su sitio y a la vista", async ({ page }) => {
    await notaNueva(page);
    await editor(page).fill("Mi idea");
    await expect.poll(() => textos(page)).toEqual(["subrayado: Mi idea"]);
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      Object.assign(window, { repararBD: () => { IDBObjectStore.prototype.put = original; } });
      IDBObjectStore.prototype.put = function (...datos) {
        if (this.name === "notas") throw new DOMException("sin espacio", "QuotaExceededError");
        return original.apply(this, datos);
      };
    });
    await destino(page, "capitulo").click();
    await expect(page.locator("#error-notas")).toBeVisible();
    await expect(destino(page, "suelta")).toHaveAttribute("aria-pressed", "true");
    await expect(editor(page)).toHaveValue("Mi idea");
    expect(await textos(page)).toEqual(["subrayado: Mi idea"]);
    await page.evaluate(() => (window as unknown as { repararBD(): void }).repararBD());
    await destino(page, "capitulo").click();
    await expect.poll(() => textos(page)).toEqual(["capitulo: Mi idea"]);
  });

  test("el enlace funciona en los dos sentidos, sin contar como lectura y con «Volver»", async ({ page }) => {
    await notaNueva(page);
    await destino(page, "capitulo").click();
    await editor(page).fill("Mi idea");
    await expect(page.locator("#btn-ver-cuaderno")).toHaveText("Ver en el cuaderno del capítulo");
    await page.locator("#btn-ver-cuaderno").click();
    const enlace = page.locator("#lista-capitulo .enlace-pasaje");
    await expect(page.locator("#lista-capitulo .texto-entrada")).toHaveText("Mi idea");
    await expect(enlace).toContainText("Párrafo 1");
    await page.screenshot({ path: "test-results/cuaderno-capitulo.png" });
    await page.locator("#btn-cerrar-capitulo").click();

    // Desde otro capítulo, por el cajón: se abre su cuaderno, y su enlace lleva al pasaje.
    await irACapitulo(page, 3);
    const antes = await guardadoQuieto(page);
    await cajon(page);
    await expect(page.locator('.marca-cajon[data-tipo="subrayado"]')).toContainText("Su nota está en un cuaderno");
    await page.locator('.marca-cajon[data-tipo="nota_libro"] button').click();
    await expect(page.locator("#titulo-capitulo")).toHaveText("Capítulo 1");
    await enlace.click();
    await expect(page.locator("#hoja-capitulo")).toBeHidden();
    await expect(page.locator("#progreso")).toContainText("Capítulo 1");
    await expect(page.locator("#btn-volver-salto")).toBeVisible();
    // Y del pasaje, a su texto.
    await tocarMarca(page);
    await expect(destino(page, "capitulo")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#globo-contenido")).toHaveText("Mi idea");
    await page.locator("#btn-volver-salto").click();
    await expect(page.locator("#progreso")).toContainText("Capítulo 3");
    expect((await guardado(page)).progreso.cfi).toBe(antes.progreso.cfi);
  });

  test("borrar un lado no borra el otro, y los dos se deshacen", async ({ page }) => {
    await notaNueva(page);
    await destino(page, "libro").click();
    await editor(page).fill("Mi idea");
    await expect(page.locator("#btn-borrar-nota")).toHaveText("Borrar entrada");
    await page.locator("#btn-borrar-nota").click();
    await expect(page.locator("#texto-deshacer")).toHaveText("Entrada borrada");
    expect((await guardadas(page)).map(n => n.tipo)).toEqual(["subrayado"]);
    await page.locator("#btn-deshacer").click();
    await expect.poll(() => textos(page)).toEqual(["libro: Mi idea"]);

    await tocarMarca(page);
    await destino(page, "suelta").click();
    // El texto vino a la nota suelta: se devuelve al cuaderno para borrar solo el subrayado.
    await destino(page, "libro").click();
    await expect.poll(() => textos(page)).toEqual(["libro: Mi idea"]);
    await paginaLimpia(page);
    await cajon(page);
    await page.locator('.marca-cajon[data-tipo="nota_libro"] button').click();
    const fila = page.locator("#lista-cuaderno .entrada-cuaderno");
    await fila.getByText("Editar").click();
    await fila.getByText("Borrar entrada").click();
    await expect(fila).toHaveCount(0);
    await page.locator("#btn-deshacer").click();
    await expect(fila).toContainText("Mi idea");
  });

  test("sin el subrayado, el enlace del cuaderno sigue llevando a su sitio", async ({ page }) => {
    await notaNueva(page);
    await destino(page, "libro").click();
    await editor(page).fill("Mi idea");
    await expect.poll(() => textos(page)).toEqual(["libro: Mi idea"]);
    const [subrayado] = (await guardadas(page)).filter(n => n.tipo === "subrayado");
    await page.evaluate(nota => new Promise<void>(listo => {
      const bd = indexedDB.open("mi-lector");
      bd.onsuccess = () => {
        const tx = bd.result.transaction("notas", "readwrite");
        tx.objectStore("notas").put({ ...nota, borrado: true, version: nota.version + 1 });
        tx.oncomplete = () => { bd.result.close(); listo(); };
      };
    }), subrayado);
    await page.reload();
    await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
    await irACapitulo(page, 3);
    await cajon(page);
    await page.locator('.marca-cajon[data-tipo="nota_libro"] button').click();
    await page.locator("#lista-cuaderno .enlace-pasaje").click();
    await expect(page.locator("#progreso")).toContainText("Capítulo 1");
  });
});

test.describe("a mano, en la tablet", () => {
  test.use(TABLET);
  test.beforeEach(async ({ page }) => {
    await simularLasNotas(page);
    await abrir(page);
  });

  test("el lápiz dice adónde va y abre el sitio exacto de los tres destinos", async ({ page }) => {
    await notaNueva(page);
    await expect(lapiz(page)).toHaveText("Escribir a mano");
    await destino(page, "libro").click();
    await expect(lapiz(page)).toHaveText("Escribir a mano en el libro");
    await destino(page, "capitulo").click();
    await expect(lapiz(page)).toHaveText("Escribir a mano en el capítulo");
    await page.screenshot({ path: "test-results/destinos-tablet.png" });

    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    await destino(page, "libro").click();
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(2);
    await destino(page, "suelta").click();
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(3);
    const [capitulo, libro, suelta] = await pedidas(page);
    expect(capitulo.nombre).toBe("01 · Capítulo 1");
    expect(capitulo.cuadernoId).toMatch(/^milector-capitulo-[0-9a-f]{64}$/);
    expect(libro).toMatchObject({ tipo: "general", nombre: "Cuaderno del libro" });
    expect(suelta.tipo).toBe("pasaje");
    for (const p of [capitulo, libro]) {
      expect(p.enlaceTexto).toContain("Párrafo 1");
      expect(p.cita).toBeUndefined();
    }
    expect(suelta).not.toHaveProperty("enlaceId");
    const entradas = (await guardadas(page)).filter(n => n.tipo === "nota_libro" && n.enlaces.length);
    expect(entradas.map(n => n.id).sort()).toEqual([capitulo.enlaceId, libro.enlaceId].sort());
  });

  test("al volver sigue el mismo pasaje, con lo escrito y su enlace, y la siguiente propone lo mismo", async ({ page }) => {
    await notaNueva(page);
    await destino(page, "capitulo").click();
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    await escribir(page);
    await volver(page);
    await expect(globo(page).locator(".paginas-escritas img")).toBeVisible();
    await expect(lapiz(page)).toHaveText("Seguir escribiendo a mano");
    await expect(globo(page).locator(".zona-enlace")).toHaveCount(1);
    await page.screenshot({ path: "test-results/enlace-globo.png" });

    // Desde el cuaderno del capítulo, sin haber tecleado nada, la zona de la hoja lleva al pasaje.
    await page.locator("#btn-ver-cuaderno").click();
    await expect(page.locator("#hoja-capitulo .paginas-escritas img")).toBeVisible();
    await expect(page.locator("#lista-capitulo .ficha-a-mano")).toHaveText("Escrita a mano");
    await page.locator("#hoja-capitulo .zona-enlace").click();
    await expect(page.locator("#hoja-capitulo")).toBeHidden();
    await expect(page.locator("#btn-volver-salto")).toBeVisible();

    await irACapitulo(page, 2);
    await notaNueva(page);
    await expect(lapiz(page)).toHaveText("Escribir a mano en el capítulo");
  });

  test("una nota nueva desde el cuaderno lleva su lugar; abrirlo para mirar no crea nada", async ({ page }) => {
    const libro = async () => (await guardadas(page)).filter(n => n.tipo === "nota_libro" && !n.id.startsWith("general-"));
    await irACapitulo(page, 2);
    await cajon(page);
    await page.locator("#btn-cajon-cuaderno").click();
    await page.locator("#btn-cuaderno-a-mano").click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    const [pedida] = await pedidas(page);
    expect(pedida.tipo).toBe("general");
    expect(pedida.enlaceTexto).toMatch(/^\d+ de \S+ de \d{4} · Capítulo 2$/);
    // Todavía sin nada escrito: está guardada, para que el enlace sepa volver, pero no se ve.
    const [entrada] = await libro();
    expect(entrada).toMatchObject({ id: pedida.enlaceId, enlaces: [pedida.enlaceId], contenido: "" });
    expect(entrada.ancla).toMatchObject({ cita: "" });
    await expect(page.locator(".entrada-cuaderno")).toHaveCount(0);

    await escribir(page);
    await volver(page);
    const fila = page.locator(`.entrada-cuaderno[data-nota-id="${pedida.enlaceId}"]`);
    await expect(fila).toContainText("Capítulo 2");
    await expect(fila.locator(".ficha-a-mano")).toHaveText("Escrita a mano");
    await expect(page.locator("#hoja-cuaderno")).toBeVisible();
    await page.screenshot({ path: "test-results/nota-nueva-a-mano.png" });

    // Abrir el cuaderno, y seguir en esa nota, no añade ninguna.
    await page.getByRole("button", { name: "Abrir el cuaderno a mano" }).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(2);
    await fila.getByRole("button", { name: "Seguir escribiendo a mano" }).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(3);
    const [, mirar, seguir] = await pedidas(page);
    expect(mirar).not.toHaveProperty("enlaceId");
    expect(seguir).toMatchObject({ enlaceId: pedida.enlaceId, enlaceTexto: pedida.enlaceTexto });
    expect(await libro()).toHaveLength(1);

    // Su lugar funciona como cualquier enlace, y en la espina ocupa ese sitio.
    await page.locator("#btn-cerrar-cuaderno").click();
    await irACapitulo(page, 1);
    await cajon(page);
    await page.locator("#btn-espina").click();
    await expect(page.locator("#espina .simbolo")).toHaveAttribute("aria-label", /^Nota del libro, escrita a mano: «.* · Capítulo 2»$/);
    await page.locator("#espina .vertebra-zona").nth(1).click();
    await expect(page.locator("#espina [data-ficha]")).toContainText("Capítulo 2");
    await page.locator("#espina .volver-cajon").click();
    await page.locator('.marca-cajon[data-tipo="nota_libro"] button', { hasText: "Capítulo 2" }).click();
    await fila.locator(".enlace-pasaje").click();
    await expect(page.locator("#progreso")).toContainText("Capítulo 2");
  });

  test("mirar el cuaderno de un capítulo recién estrenado no le añade una nota en blanco", async ({ page }) => {
    await cajon(page);
    await page.locator("#btn-cajon-capitulo").click();
    await page.locator("#btn-capitulo-a-mano").click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    await escribir(page);
    await volver(page);
    await expect(page.locator("#lista-capitulo .entrada-cuaderno")).toHaveCount(1);
    await page.getByRole("button", { name: "Abrir el cuaderno a mano" }).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(2);
    await volver(page);
    await expect(page.locator("#hoja-capitulo")).toBeVisible();
    await expect(page.locator("#aviso-escritas")).toBeHidden();
    expect((await guardadas(page)).map(n => [n.tipo, !!n.capituloCfi])).toEqual([["nota_libro", true]]);
  });

  test("la cita viaja con la letra que se está leyendo, solo si Las notas la sabe usar", async ({ page }) => {
    const elegir = (id: string) => page.locator(`#panel-pagina [data-fuente="${id}"]`).dispatchEvent("click");
    const pedir = async (cuantas: number) => {
      await lapiz(page).click();
      await expect.poll(async () => (await pedidas(page)).length).toBe(cuantas);
      return (await pedidas(page))[cuantas - 1];
    };
    await notaNueva(page);
    await destino(page, "libro").click();
    expect(await pedir(1)).not.toHaveProperty("enlaceLetra");
    await enLasNotas(page, s => { s.funciones = "enlaces,letra-cita"; });
    expect((await pedir(2)).enlaceLetra).toBe("newsreader"); // la de partida también se dice
    await elegir("literata");
    expect((await pedir(3)).enlaceLetra).toBe("literata");
    await destino(page, "suelta").click();
    expect(await pedir(4)).not.toHaveProperty("enlaceLetra");
  });

  test("un enlace en cuadrito también lleva a su pasaje, y puede volver a ser cita", async ({ page }) => {
    await enLasNotas(page, s => { s.funciones = "enlaces,enlace-cuadro"; });
    await notaNueva(page);
    await destino(page, "capitulo").click();
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    const { enlaceId } = (await pedidas(page))[0];
    await escribir(page);
    await volver(page);
    const enlace = globo(page).locator(".zona-enlace");
    await expect(enlace).toHaveCount(1);
    await expect(enlace).not.toHaveClass(/cuadro/);
    await darForma(page, enlaceId!, "cuadro");
    await volver(page);
    await expect(enlace).toHaveClass(/cuadro/);
    await page.locator("#btn-ver-cuaderno").click();
    await page.locator("#hoja-capitulo .zona-enlace.cuadro").click();
    await expect(page.locator("#hoja-capitulo")).toBeHidden();
    await darForma(page, enlaceId!, "cita");
    await volver(page);
    await expect(enlace).toHaveCount(1);
    await expect(enlace).not.toHaveClass(/cuadro/);
  });

  test("con una versión de Las notas sin etiquetas, el cuaderno se abre como antes", async ({ page }) => {
    await enLasNotas(page, s => { s.funciones = ""; });
    await cajon(page);
    await page.locator("#btn-cajon-capitulo").click();
    await page.locator("#btn-capitulo-a-mano").click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    expect((await pedidas(page))[0]).not.toHaveProperty("enlaceId");
    expect((await guardadas(page)).filter(n => n.tipo === "nota_libro")).toEqual([]);
    await expect(page.locator("#aviso-escritas")).toBeHidden();
  });

  test("si Android cerró la app, tocar el enlace abre el libro en su pasaje, aunque la entrada se borrara", async ({ page }) => {
    await notaNueva(page);
    await destino(page, "libro").click();
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    const [{ cuadernoId, libroId, enlaceId }] = await pedidas(page);
    const tocarEnlace = async () => {
      await enLasNotas(page, s => { s.vuelta = { cuadernoId, libroId, enlaceId }; });
      await page.reload();
      await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
    };
    await tocarEnlace();
    await expect(globo(page)).toBeVisible();
    await expect(destino(page, "libro")).toHaveAttribute("aria-pressed", "true");

    await page.locator("#btn-borrar-nota").click();
    await irACapitulo(page, 3);
    await tocarEnlace();
    await expect(page.locator("#progreso")).toContainText("Capítulo 1");
    await expect(page.locator("#aviso-escritas")).toBeHidden();
    await enLasNotas(page, s => { s.vuelta = { cuadernoId, libroId, enlaceId: "no-existe" }; });
    await page.reload();
    await expect(page.locator("#aviso-escritas")).toContainText("ya no tiene su nota");
    await expect(page.locator("body")).toHaveAttribute("data-vista", "lector");
  });

  test("con copias del enlace todas se tocan, y una llevada a otro cuaderno vuelve igual a su pasaje", async ({ page }) => {
    await notaNueva(page);
    await destino(page, "capitulo").click();
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    const [{ cuadernoId, libroId, enlaceId }] = await pedidas(page);
    await enLasNotas(page, s => {
      const [primera] = s.enlaces[cuadernoId];
      s.enlaces[cuadernoId].push({ ...primera, arriba: 0.7 });
    });
    await volver(page);
    await expect(globo(page).locator(".paginas-escritas img")).toHaveCount(1);
    await expect(globo(page).locator(".zona-enlace")).toHaveCount(2);
    await globo(page).locator(".zona-enlace").last().click();
    await expect(globo(page)).toBeHidden();

    // Las notas manda el cuaderno general del libro si la etiqueta está en uno que MI lector no conoce.
    await irACapitulo(page, 3);
    await enLasNotas(page, s => { s.vuelta = { cuadernoId: "milector-general-" + libroId, libroId, enlaceId }; });
    await page.reload();
    await expect(globo(page)).toBeVisible();
    await expect(page.locator("#progreso")).toContainText("Capítulo 1");
    await expect(destino(page, "capitulo")).toHaveAttribute("aria-pressed", "true");
  });

  test("con una versión de Las notas que no sabe de enlaces se explica y se puede teclear", async ({ page }) => {
    await enLasNotas(page, s => { s.funciones = ""; });
    await notaNueva(page);
    await destino(page, "capitulo").click();
    await lapiz(page).click();
    await expect(page.locator("#aviso-escritas")).toContainText("Puedes teclear la nota, o elegir «Suelta»");
    expect(await pedidas(page)).toHaveLength(0);
    expect((await guardadas(page)).map(n => n.tipo)).toEqual(["subrayado"]);
    await editor(page).fill("Mi idea");
    await expect.poll(() => textos(page)).toEqual(["capitulo: Mi idea"]);
    await destino(page, "suelta").click();
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
  });

  test("con tinta en el pasaje nada se muda: se ven los dos sitios y se elige cuál abrir", async ({ page }) => {
    await notaNueva(page);
    await editor(page).fill("Junto a mi letra");
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(1);
    await escribir(page);
    await volver(page);
    await expect(lapiz(page)).toHaveText("Seguir escribiendo a mano");
    await destino(page, "libro").click();
    await expect(editor(page)).toHaveValue("");
    await expect(destino(page, "suelta")).toHaveAttribute("data-con-nota", "");
    await lapiz(page).click();
    await expect.poll(async () => (await pedidas(page)).length).toBe(2);
    await volver(page);
    await expect(lapiz(page)).toHaveText("Seguir escribiendo a mano");
    await expect(destino(page, "suelta")).toHaveAttribute("data-con-nota", "");
    await expect(destino(page, "libro")).toHaveAttribute("data-con-nota", "");
    expect(await textos(page)).toEqual(["subrayado: Junto a mi letra"]);
    await destino(page, "suelta").click();
    await expect(page.locator("#globo-contenido")).toHaveText("Junto a mi letra");
  });
});
