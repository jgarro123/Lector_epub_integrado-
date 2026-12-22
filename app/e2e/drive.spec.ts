// Prueba de extremo a extremo del panel de Google Drive.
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
    if (id === "about") return ruta.fulfill({ json: { user: { permissionId: "mi-cuenta" } } });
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

test("conectar activa la sincronización en un paso, recuerda la sesión y confirma antes de desconectar", async ({ page, context }) => {
  test.setTimeout(60_000);
  const google = await simularGoogle(context);
  await page.goto("/");

  // 1. Abrir el panel: al principio no hay sesión.
  await page.locator("#sello-drive").click();
  await expect(page.locator("#drive-estado")).toHaveText("No conectado.");
  await expect(page.locator("#drive-detalle")).toContainText("Al conectar se guardarán tus EPUB, notas y avances");
  await expect(page.locator("#panel-drive button:visible")).toHaveText(["Conectar con Google", "Cerrar"]);

  // 2. Conectar: se abre la ventana de Google, vuelve sola y ya queda sincronizando.
  // La ventana carga la app entera otra vez. Con el servidor recién arrancado y otras pruebas a la vez,
  // cada carga tarda más de los 5 segundos que se esperan normalmente.
  await page.locator("#btn-conectar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.", { timeout: 20_000 });
  await expect(page.locator("#btn-sincronizar")).toHaveText("Sincronizar ahora");
  expect(google.pedidos).toContain("/token");
  expect([...google.archivos.values()].map(a => a.name)).toEqual([expect.stringMatching(/^dispositivos\//)]);

  // 3. Se cierra como todo lo demás: con Esc o tocando fuera.
  await page.keyboard.press("Escape");
  await expect(page.locator("#panel-drive")).toBeHidden();
  await page.locator("#sello-drive").click();
  await page.mouse.click(20, 650);
  await expect(page.locator("#panel-drive")).toBeHidden();

  // 4. Al recargar, la sesión sigue (está guardada en el dispositivo).
  await page.reload();
  await page.locator("#sello-drive").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.");

  // 5. Desconectar pide un segundo toque, anula el permiso en Google y vuelve a "No conectado".
  await page.locator("#btn-desconectar").click();
  await expect(page.locator("#btn-desconectar")).toContainText("Tus libros y notas siguen aquí");
  expect(google.pedidos).not.toContain("/revoke");
  await page.locator("#btn-desconectar").click();
  await expect(page.locator("#drive-estado")).toHaveText("No conectado.");
  expect(google.pedidos).toContain("/revoke");
  await expect(page.locator("#btn-conectar")).toBeVisible();
});
