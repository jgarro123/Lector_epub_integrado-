// El puente con Las notas, con una app simulada: qué se le pide, qué se ve al volver y que
// ninguna nota con tinta se trate como vacía (docs/nota-escrita.md).
import { test, expect, type Locator, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { abrir, cajon, paginaLimpia, seleccionar } from "./ayudas-cajon";
import { mostrarBarras } from "./barras";
import { crearDrive } from "./drive-simulado";
import { enLasNotas, escribir, simulada, simularLasNotas, TABLET, volver } from "./ayudas-lasnotas";

const globo = (page: Page) => page.locator("#globo-nota");
const lapiz = (page: Page, ventana: string) => page.locator(ventana + " .btn-lapiz");

/** Subraya, abre la nota y toca el lápiz. */
async function escribirEnPasaje(page: Page) {
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await expect(globo(page)).toBeVisible();
  await lapiz(page, "#globo-nota").click();
  await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
}

test("en el PC no hay lápiz", async ({ page }) => {
  await abrir(page);
  await seleccionar(page);
  await page.locator("#btn-nota-seleccion").click();
  await expect(globo(page)).toBeVisible();
  await expect(page.locator(".btn-lapiz:visible, #btn-cuaderno-a-mano:visible, #btn-capitulo-a-mano:visible")).toHaveCount(0);
});

test.describe("en la tablet", () => {
  test.use(TABLET);
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await simularLasNotas(page);
    await abrir(page);
  });

  test("un pasaje abre siempre su misma hoja y se ve al volver", async ({ page }) => {
    await escribirEnPasaje(page);
    const [primera] = (await simulada(page)).pedidas;
    expect(primera).toMatchObject({ tipo: "pasaje", yaVista: false, libro: "Libro de prueba" });
    expect(primera.cuadernoId).toMatch(/^milector-pasaje-[a-z0-9-]+$/);
    expect(primera.cita).toContain("Párrafo 1");
    expect(primera.portada).toBeUndefined(); // este libro no trae: la nota se abre igual

    await escribir(page);
    await volver(page);
    await expect(globo(page).locator(".paginas-escritas img")).toBeVisible();
    await expect(lapiz(page, "#globo-nota")).toHaveText("Seguir escribiendo a mano");
    await page.screenshot({ path: "test-results/escrita-globo.png" });

    await lapiz(page, "#globo-nota").click();
    await expect.poll(async () => (await simulada(page)).pedidas.length).toBe(2);
    const segunda = (await simulada(page)).pedidas[1];
    expect(segunda).toMatchObject({ cuadernoId: primera.cuadernoId, yaVista: true });

    // El cajón lo cuenta como nota aunque no tenga una sola letra.
    await page.locator("#btn-cerrar-globo").click();
    await expect(page.locator('.regla-marca[data-con-nota="true"]')).toHaveCount(1);
    await cajon(page);
    await expect(page.locator("#lista-cajon .ficha-a-mano")).toHaveText("Escrita a mano");
  });

  test("la petición lleva la portada del libro", async ({ page }) => {
    await page.locator("#selector").setInputFiles(fileURLToPath(new URL("./fixtures/con-portada.epub", import.meta.url)));
    await expect(page.locator("#titulo-libro")).toHaveText("Libro con portada");
    await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
    await cajon(page);
    await page.locator("#btn-cajon-capitulo").click();
    await page.locator("#btn-capitulo-a-mano").click();
    await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
    const [pedida] = (await simulada(page)).pedidas;
    expect(pedida.libro).toBe("Libro con portada");
    const ancho = await page.evaluate(async base64 => {
      const imagen = await fetch("data:image/jpeg;base64," + base64).then(r => r.blob()).then(createImageBitmap);
      return imagen.width;
    }, pedida.portada);
    expect(ancho).toBeGreaterThan(0);
    expect(ancho).toBeLessThanOrEqual(320);
  });

  test("si Android cerró la app, «Volver al libro» abre la nota desde cero", async ({ page }) => {
    await escribirEnPasaje(page);
    await escribir(page);
    await enLasNotas(page, s => { s.vuelta = { cuadernoId: s.pedidas[0].cuadernoId, libroId: s.pedidas[0].libroId }; });
    await page.reload();
    await expect(globo(page).locator(".paginas-escritas img")).toBeVisible();
    // Sin internet ni Las notas, la copia sigue ahí.
    await enLasNotas(page, s => { s.estado = "no-instalada"; });
    await page.reload();
    await expect(page.locator("#btn-cajon-capitulo")).toBeEnabled();
    await cajon(page);
    await page.locator("#lista-cajon .ficha-cajon").click();
    await expect(globo(page).locator(".paginas-escritas img")).toBeVisible();
  });

  test("abrir la hoja y no escribir nada no deja señal de lápiz", async ({ page }) => {
    await escribirEnPasaje(page);
    await volver(page);
    await expect(lapiz(page, "#globo-nota")).toHaveText("Escribir a mano");
    await page.locator("#btn-cerrar-globo").click();
    await cajon(page);
    await expect(page.locator("#lista-cajon .ficha-cajon")).toHaveCount(1);
    await expect(page.locator(".ficha-a-mano")).toHaveCount(0);
  });

  test("sin Las notas se explica y no queda una nota en blanco", async ({ page }) => {
    await enLasNotas(page, s => { s.estado = "no-instalada"; });
    await cajon(page);
    await page.locator("#btn-cajon-capitulo").click();
    await page.locator("#btn-capitulo-a-mano").click();
    await expect(page.locator("#aviso-escritas")).toContainText("hace falta la app Las notas");
    await page.locator("#btn-cerrar-capitulo").click();
    await expect(page.locator("#cajon-vacio")).toBeVisible();
    expect((await simulada(page)).pedidas).toHaveLength(0);
  });

  test("la nota de un capítulo lleva a la misma hoja después de borrarla", async ({ page }) => {
    const abrirCapitulo = async () => {
      await cajon(page);
      await page.locator("#btn-cajon-capitulo").click();
    };
    await abrirCapitulo();
    await page.locator("#editor-capitulo").fill("Lo tecleado");
    await expect(page.locator("#btn-borrar-capitulo")).toBeVisible();
    await expect(lapiz(page, "#hoja-capitulo")).toBeHidden(); // todavía no hay cuaderno que abrir
    await page.locator("#btn-capitulo-a-mano").click();
    await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
    await escribir(page);
    await volver(page);
    await expect(page.locator("#hoja-capitulo .paginas-escritas img")).toBeVisible();
    await page.screenshot({ path: "test-results/escrita-capitulo.png" });
    await page.locator("#btn-borrar-capitulo").click();
    await expect(page.locator("#texto-deshacer")).toHaveText("Nota borrada. La hoja sigue en Las notas");

    await abrirCapitulo();
    // Se borró lo tecleado. La hoja sigue donde estaba, y abrirla para mirar no empieza otra nota.
    await expect(page.locator("#hoja-capitulo .paginas-escritas img")).toBeVisible();
    await expect(lapiz(page, "#hoja-capitulo").first()).toHaveText("Abrir el cuaderno a mano");
    await lapiz(page, "#hoja-capitulo").first().click();
    await expect.poll(async () => (await simulada(page)).pedidas.length).toBe(2);
    const [antes, ahora] = (await simulada(page)).pedidas;
    expect(ahora.cuadernoId).toBe(antes.cuadernoId);
    expect(ahora).toMatchObject({ tipo: "capitulo", yaVista: true });
    expect(ahora).not.toHaveProperty("enlaceId");
    expect(ahora.nombre).toMatch(/^\d\d · Capítulo 1$/);
  });

  test("el cuaderno a mano aparece con la tinta y cerrarlo sin texto no lo borra", async ({ page }) => {
    await cajon(page);
    await page.locator("#btn-cajon-cuaderno").click();
    await page.locator("#btn-cuaderno-a-mano").click();
    await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
    // La entrada en blanco que se abrió sola se descarta, y la hoja aún no tiene nada.
    await expect(page.locator(".entrada-cuaderno")).toHaveCount(0);
    await escribir(page);
    await volver(page);
    const entrada = page.locator('.entrada-cuaderno[data-nota-id^="general-"]');
    await expect(entrada.locator(".paginas-escritas img")).toBeVisible();
    await expect(entrada.locator(".btn-lapiz")).toHaveText("Abrir el cuaderno a mano");
    await expect(page.locator(".entrada-cuaderno")).toHaveCount(2); // la hoja entera y la nota que se empezó
    await page.screenshot({ path: "test-results/escrita-cuaderno.png" });

    await entrada.getByRole("button", { name: "Editar" }).click();
    await entrada.locator("textarea").fill("Unas palabras para buscar");
    await entrada.getByRole("button", { name: "Cerrar entrada" }).click();
    await entrada.getByRole("button", { name: "Editar" }).click();
    await entrada.locator("textarea").fill("");
    await entrada.getByRole("button", { name: "Cerrar entrada" }).click();
    await expect(entrada).toHaveCount(1);
    await expect(entrada.locator(".paginas-escritas img")).toBeVisible();
    await expect(page.locator("#aviso-deshacer")).toBeHidden();
  });

  test("la esquina no quita un marcador que tiene tinta", async ({ page }) => {
    await page.locator("#esquina-pagina").click();
    await page.locator("#btn-anotar-marcador").click();
    await lapiz(page, "#globo-nota").click();
    await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
    await escribir(page);
    await volver(page);
    await expect(globo(page).locator("img")).toBeVisible();
    await page.locator("#btn-cerrar-globo").click();
    const esquina = page.locator("#esquina-pagina");
    await expect(esquina).toHaveAttribute("title", "Ver la nota del marcador");
    await esquina.click();
    await expect(globo(page).locator("img")).toBeVisible();
    await expect(esquina).toHaveAttribute("aria-pressed", "true");
  });

  test("papelera, hoja desaparecida y app ocupada: la última copia siempre se ve", async ({ page }) => {
    await escribirEnPasaje(page);
    await escribir(page);
    await enLasNotas(page, s => { s.ocupada = 1; });
    await volver(page);
    await expect(globo(page).locator(".explicacion-escrita")).toContainText("Hay una hoja escrita a mano.");
    await expect(globo(page).locator("img")).toBeVisible(); // al reintentar

    await enLasNotas(page, s => { Object.values(s.cuadernos)[0].estado = "papelera"; });
    await volver(page, false);
    await expect(globo(page).locator(".explicacion-escrita")).toContainText("papelera");
    await expect(globo(page).locator("img")).toBeVisible();

    await enLasNotas(page, s => { s.cuadernos = {}; });
    await volver(page, false);
    await expect(globo(page).locator(".explicacion-escrita")).toContainText("última copia");
    await expect(globo(page).locator("img")).toBeVisible();
    await lapiz(page, "#globo-nota").click();
    await expect.poll(async () => (await simulada(page)).pedidas.at(-1)?.yaVista).toBe(true);
  });

  test("volver a una nota borrada lo explica sin perder el libro", async ({ page }) => {
    await escribirEnPasaje(page);
    await escribir(page);
    await page.locator("#btn-borrar-nota").click();
    await paginaLimpia(page);
    await volver(page);
    await expect(page.locator("#aviso-escritas")).toContainText("ya no está en MI lector");
    await expect(page.locator("body")).toHaveAttribute("data-vista", "lector");
    // «Deshacer» la recupera con su hoja, porque el vínculo es el id.
    await page.locator("#btn-deshacer").click();
    await cajon(page);
    await expect(page.locator(".ficha-a-mano")).toHaveCount(1);
  });

  test("lo escrito aquí se ve en el PC, también sin internet, y allí no se puede perder", async ({ page, context, browser }) => {
    test.setTimeout(90_000);
    const drive = crearDrive();
    await drive.conectar(context);
    // La sesión de Google se da por hecha: dentro de la app el inicio pasa por el navegador del sistema.
    await conSesion(page);
    await page.locator("#esquina-pagina").click();
    await page.locator("#btn-anotar-marcador").click();
    await lapiz(page, "#globo-nota").click();
    await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
    await escribir(page, "#336699");
    await volver(page);
    await expect(globo(page).locator("img")).toBeVisible();
    await page.locator("#btn-cerrar-globo").click();
    await mostrarBarras(page);
    await page.locator("#btn-biblioteca").click();
    await sincronizar(page, "Activar sincronización");
    const hojas = () => [...drive.archivos.values()].filter(f => f.name.endsWith(".webp"));
    expect(hojas()).toHaveLength(1);

    const pc = await browser.newContext({ userAgent: undefined, viewport: { width: 1000, height: 700 } });
    try {
      await drive.conectar(pc);
      const otra = await pc.newPage();
      await otra.goto(new URL("/", page.url()).href);
      await conSesion(otra);
      await sincronizar(otra, "Activar sincronización");
      await expect(otra.locator(".libro:not([data-descarga])")).toHaveCount(1);
      await otra.locator(".libro-abrir").click();
      await expect(otra.locator("#btn-cajon-capitulo")).toBeEnabled();
      await cajon(otra);
      await expect(otra.locator(".ficha-a-mano")).toHaveText("Escrita a mano");
      drive.red(false);
      await otra.locator("#lista-cajon .ficha-cajon").click();
      const imagen = globo(otra).locator(".paginas-escritas img");
      await expect(imagen).toBeVisible();
      expect(await color(imagen)).toEqual([0x33, 0x66, 0x99]);
      await expect(globo(otra).locator(".btn-lapiz")).toBeHidden();
      await otra.screenshot({ path: "test-results/escrita-en-pc.png" });
      // Sin una sola letra, pero con tinta: la esquina abre la nota en vez de quitar el marcador.
      await otra.locator("#btn-cerrar-globo").click();
      await paginaLimpia(otra);
      const esquina = otra.locator("#esquina-pagina");
      await expect(esquina).toHaveAttribute("title", "Ver la nota del marcador");
      await esquina.click();
      await expect(imagen).toBeVisible();
      drive.red(true);

      // Seguir escribiendo en la tablet sube la imagen nueva sola y retira la anterior.
      await enLasNotas(page, s => {
        const [c] = Object.values(s.cuadernos);
        c.marca = "otra";
        Object.assign(c.paginas[0], { marca: "otra", tono: "#aa3311" });
      });
      const [antes] = hojas();
      await volver(page, false);
      await expect.poll(() => hojas().map(f => f.name !== antes.name), { timeout: 15_000 }).toEqual([true]);
      await otra.locator("#btn-cerrar-globo").click();
      await mostrarBarras(otra);
      await otra.locator("#btn-biblioteca").click();
      await sincronizar(otra, "Sincronizar ahora");
      await otra.locator(".libro-abrir").click();
      await expect(otra.locator("#btn-cajon-capitulo")).toBeEnabled();
      await cajon(otra);
      await otra.locator("#lista-cajon .ficha-cajon").click();
      await expect.poll(() => color(imagen)).toEqual([0xaa, 0x33, 0x11]);
    } finally {
      await pc.close();
    }
  });
});

async function conSesion(page: Page) {
  await page.evaluate(() => new Promise<void>((listo, fallo) => {
    const bd = indexedDB.open("mi-lector");
    bd.onerror = () => fallo(bd.error);
    bd.onsuccess = () => {
      const tx = bd.result.transaction("datos", "readwrite");
      tx.objectStore("datos").put({ accessToken: "A", refreshToken: "R", expiraEn: Date.now() + 3_600_000 }, "sesion-google");
      tx.oncomplete = () => { bd.result.close(); listo(); };
    };
  }));
}

async function sincronizar(page: Page, boton: string) {
  await page.locator("#sello-drive").click();
  await expect(page.locator("#btn-sincronizar")).toHaveText(boton);
  await page.locator("#btn-sincronizar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.", { timeout: 15_000 });
  await page.locator("#btn-cerrar-drive").click();
}

/** El color del centro de la hoja, redondeado: WebP lo cambia un poco al comprimir. */
const color = (imagen: Locator) => imagen.evaluate(async el => {
  const img = el as HTMLImageElement;
  await img.decode();
  const lienzo = new OffscreenCanvas(1, 1).getContext("2d")!;
  lienzo.drawImage(img, img.naturalWidth / 2, img.naturalHeight / 2, 1, 1, 0, 0, 1, 1);
  return [...lienzo.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => Math.round(v / 17) * 17);
});
