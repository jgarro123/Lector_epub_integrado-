import { expect, type Page } from "@playwright/test";

// Un toque dentro del tercio central, libre también con una hoja abierta.
export async function mostrarBarras(page: Page) {
  await expect(page.locator("#progreso")).toContainText("%");
  const barra = page.locator("#barra");
  if (await barra.isHidden()) {
    const { width, height } = page.viewportSize()!;
    await page.mouse.click(width * 0.42, height * 0.32);
  }
  await expect(barra).toBeVisible();
}
