// El puente con Las notas, con una app simulada: qué se le pide, qué se ve al volver y que
// ninguna nota con tinta se trate como vacía (docs/nota-escrita.md).
import { test, expect, type Page } from "@playwright/test";
import { abrir, cajon, paginaLimpia, seleccionar } from "./ayudas-cajon";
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
  await expect(page.locator(".btn-lapiz:visible, #btn-cuaderno-a-mano:visible")).toHaveCount(0);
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
    await lapiz(page, "#hoja-capitulo").click();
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
    await lapiz(page, "#hoja-capitulo").click();
    await expect.poll(async () => (await simulada(page))?.pedidas.length).toBe(1);
    await escribir(page);
    await volver(page);
    await expect(page.locator("#hoja-capitulo .paginas-escritas img")).toBeVisible();
    await page.screenshot({ path: "test-results/escrita-capitulo.png" });
    await page.locator("#btn-borrar-capitulo").click();
    await expect(page.locator("#texto-deshacer")).toHaveText("Nota borrada. La hoja sigue en Las notas");

    await abrirCapitulo();
    await expect(page.locator("#hoja-capitulo .paginas-escritas img")).toHaveCount(0);
    await lapiz(page, "#hoja-capitulo").click();
    await expect.poll(async () => (await simulada(page)).pedidas.length).toBe(2);
    const [antes, ahora] = (await simulada(page)).pedidas;
    expect(ahora.cuadernoId).toBe(antes.cuadernoId);
    expect(ahora).toMatchObject({ tipo: "capitulo", yaVista: true });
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
    const entrada = page.locator(".entrada-cuaderno");
    await expect(entrada.locator(".paginas-escritas img")).toBeVisible();
    await expect(page.locator("#btn-cuaderno-a-mano")).toBeHidden();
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
    await expect(globo(page).locator(".explicacion-escrita")).toHaveText("Hay una hoja escrita a mano.");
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
});
