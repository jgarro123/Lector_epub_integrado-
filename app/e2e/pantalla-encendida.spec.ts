// La pantalla no se apaga mientras hay un libro delante. Aquí se comprueba lo que la app le pide a
// Android; que Android lo cumpla solo se puede ver en un aparato.
import { expect, test, type Page } from "@playwright/test";
import { abrir, cajon } from "./ayudas-cajon";
import { simularLasNotas, TABLET } from "./ayudas-lasnotas";
import { mostrarBarras } from "./barras";

const encendida = (page: Page) => page.evaluate(() => (window as { pantallaEncendida?: boolean }).pantallaEncendida);

async function abrirAjuste(page: Page) {
  await mostrarBarras(page);
  await page.locator("#btn-aa").click();
  await page.getByText("Más ajustes").click();
}

test("en el PC no aparece el ajuste", async ({ page }) => {
  await abrir(page);
  await abrirAjuste(page);
  await expect(page.locator("#panel-pagina [data-interlineado]").first()).toBeVisible();
  await expect(page.locator("#panel-pagina [data-encendida]")).toHaveCount(0);
});

for (const [aparato, opciones] of Object.entries({
  tablet: TABLET,
  celular: { ...TABLET, viewport: { width: 400, height: 800 } },
})) {
  test.describe("en " + aparato, () => {
    test.use(opciones);
    test.beforeEach(async ({ page }) => {
      test.setTimeout(60_000);
      await simularLasNotas(page);
    });

    test("encendida con el libro y sus paneles, normal en la biblioteca", async ({ page }) => {
      await page.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
      await page.goto("/");
      await expect.poll(() => encendida(page)).toBe(false);
      await abrir(page);
      await expect.poll(() => encendida(page)).toBe(true);
      await cajon(page);
      await page.locator("#btn-cajon-capitulo").click();
      await expect(page.locator("#hoja-capitulo")).toBeVisible();
      expect(await encendida(page)).toBe(true);

      // Android cerró la app: al abrirse otra vez con el libro, vuelve a pedirlo.
      await page.reload();
      await expect(page.locator("#progreso")).toContainText("%");
      await expect.poll(() => encendida(page)).toBe(true);
      await mostrarBarras(page);
      await page.locator("#btn-biblioteca").click();
      await expect(page.locator("#lista-libros .libro")).toHaveCount(1);
      await expect.poll(() => encendida(page)).toBe(false);
    });

    test("se puede quitar en «Aa» y se recuerda", async ({ page }) => {
      await abrir(page);
      await abrirAjuste(page);
      const siempre = page.getByRole("button", { name: "Siempre encendida" });
      const sola = page.getByRole("button", { name: "Se apaga sola" });
      await expect(siempre).toHaveAttribute("aria-pressed", "true");
      await sola.click();
      await expect(sola).toHaveAttribute("aria-pressed", "true");
      await expect(siempre).toHaveAttribute("aria-pressed", "false");
      await expect.poll(() => encendida(page)).toBe(false);
      await sola.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/pantalla-${aparato}.png` });

      await page.reload();
      await expect(page.locator("#progreso")).toContainText("%");
      await expect.poll(() => encendida(page)).toBe(false);
      await abrirAjuste(page);
      await siempre.click();
      await expect.poll(() => encendida(page)).toBe(true);
    });
  });
}
