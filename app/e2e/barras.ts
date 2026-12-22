import { expect, type Page } from "@playwright/test";

// Un toque dentro del tercio central, libre también con una hoja abierta. Con una hoja
// abierta el primer toque la cierra, como en la app, y el segundo muestra las barras.
export async function mostrarBarras(page: Page) {
  await expect(page.locator("#progreso")).toContainText("%");
  const barra = page.locator("#barra");
  const { width, height } = page.viewportSize()!;
  const tocar = () => page.mouse.click(width * 0.42, height * 0.32);
  const hojas = page.locator(".hoja:visible");
  if (await barra.isHidden() && await hojas.count()) {
    await tocar();
    await expect(hojas).toHaveCount(0);
  }
  if (await barra.isHidden()) await tocar();
  await expect(barra).toBeVisible();
}
