// Prueba de extremo a extremo del panel de Google Drive (Fase 0).
// Google se simula por completo: la página de inicio de sesión, el servidor de tokens y Drive.
// Así la prueba no necesita internet ni una cuenta real.
import { expect, test, type BrowserContext } from "@playwright/test";

// Simula a Google en todo el navegador (incluida la ventana emergente de inicio de sesión).
async function simularGoogle(context: BrowserContext) {
  const archivos = new Map<string, { name: string; contenido: string }>();
  const pedidos: string[] = [];

  await context.route("https://api.github.com/**", (r) => r.fulfill({ status: 404, body: "{}" }));

  // Página de inicio de sesión: "la persona acepta" al instante y Google la devuelve con un código.
  await context.route("https://accounts.google.com/**", (ruta) => {
    const url = new URL(ruta.request().url());
    const vuelta = `${url.searchParams.get("redirect_uri")}?state=${url.searchParams.get("state")}&code=COD`;
    return ruta.fulfill({ status: 302, headers: { location: vuelta } });
  });

  await context.route("https://oauth2.googleapis.com/**", (ruta) => {
    pedidos.push(new URL(ruta.request().url()).pathname);
    return ruta.fulfill({
      json: { access_token: "A1", refresh_token: "R1", expires_in: 3600 },
    });
  });

  // Drive en memoria: listar, crear (multipart), leer y actualizar.
  await context.route("https://www.googleapis.com/**", (ruta) => {
    const peticion = ruta.request();
    const url = new URL(peticion.url());
    const id = url.pathname.split("/").pop()!;
    if (peticion.method() === "GET" && url.pathname === "/drive/v3/files") {
      return ruta.fulfill({ json: { files: [...archivos].map(([id, a]) => ({ id, name: a.name })) } });
    }
    if (peticion.method() === "GET") return ruta.fulfill({ body: archivos.get(id)!.contenido });
    if (peticion.method() === "POST") {
      const partes = peticion.postData()!.split(/\r\n--[^\r]+/);
      const ficha = JSON.parse(partes[0].split("\r\n\r\n")[1]);
      const nuevoId = `id${archivos.size + 1}`;
      archivos.set(nuevoId, { name: ficha.name, contenido: partes[1].split("\r\n\r\n")[1] });
      return ruta.fulfill({ json: { id: nuevoId, name: ficha.name } });
    }
    archivos.get(id)!.contenido = peticion.postData()!; // PATCH
    return ruta.fulfill({ json: { id, name: archivos.get(id)!.name } });
  });

  return { archivos, pedidos };
}

test("conectar con Google, probar Drive, recordar la sesión y desconectar", async ({ page, context }) => {
  const google = await simularGoogle(context);
  await page.goto("/");

  // 1. Abrir el panel: al principio no hay sesión.
  await page.locator("#sello-drive").click();
  await expect(page.locator("#drive-estado")).toHaveText("No conectado.");

  // 2. Conectar: se abre la ventana de Google, vuelve sola y queda la sesión.
  await page.locator("#btn-conectar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Conectado a Google Drive.");
  expect(google.pedidos).toContain("/token");

  // 3. Probar Drive dos veces: escribe su archivo y luego lo actualiza.
  await page.locator("#btn-probar").click();
  await expect(page.locator("#drive-resultado li")).toHaveText(/PC \(este dispositivo\).*1 vez/);
  await page.locator("#btn-probar").click();
  await expect(page.locator("#drive-resultado li")).toHaveText(/2 veces/);
  expect(google.archivos.size).toBe(1);
  expect([...google.archivos.values()][0].name).toMatch(/^prueba-fase0-.+\.json$/);

  // 4. Al recargar, la sesión sigue (está guardada en el dispositivo).
  await page.reload();
  await page.locator("#sello-drive").click();
  await expect(page.locator("#drive-estado")).toHaveText("Conectado a Google Drive.");

  // 5. Desconectar: anula el permiso en Google y vuelve a "No conectado".
  await page.locator("#btn-desconectar").click();
  await expect(page.locator("#drive-estado")).toHaveText("No conectado.");
  expect(google.pedidos).toContain("/revoke");
  await expect(page.locator("#btn-conectar")).toBeVisible();
});
