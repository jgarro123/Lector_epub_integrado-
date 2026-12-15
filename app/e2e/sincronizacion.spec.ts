// Dos perfiles de Edge, cada uno con sus propias llaves, IndexedDB y lector.
// Solo comparten este Drive simulado. Nunca se abre una cuenta real.
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const archivo = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));
const origen = "https://www.googleapis.com";

function crearDrive() {
  const archivos = new Map<string, { id: string; name: string; modifiedTime: string; contenido: string }>();
  const carpetas: string[] = [];
  let reloj = 0;
  let descargas = 0;
  let subidas = 0;
  let sinRed = false;
  async function conectar(context: BrowserContext) {
    await context.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
    await context.route("https://accounts.google.com/**", ruta => {
      const q = new URL(ruta.request().url()).searchParams;
      const location = q.get("redirect_uri") + "?state=" + q.get("state") + "&code=simulado";
      return ruta.fulfill({ status: 302, headers: { location } });
    });
    await context.route("https://oauth2.googleapis.com/**", r =>
      r.fulfill({ json: { access_token: "A", refresh_token: "R", expires_in: 3600 } }));
    await context.route(origen + "/**", ruta => {
      if (sinRed) return ruta.abort("internetdisconnected");
      const req = ruta.request();
      const url = new URL(req.url());
      const id = url.pathname.split("/").pop()!;
      const q = url.searchParams;
      if (id === "about") return ruta.fulfill({ json: { user: { permissionId: "mi-cuenta" } } });
      if (req.method() === "GET" && id === "files") {
        const files = q.get("spaces") === "appDataFolder" ? [...archivos.values()].map(
          ({ id, name, modifiedTime }) => ({ id, name, modifiedTime })) : [];
        return ruta.fulfill({ json: { files } });
      }
      if (req.method() === "GET" && id === "epub") {
        descargas++;
        return ruta.fulfill({ path: archivo, contentType: "application/epub+zip" });
      }
      if (req.method() === "GET") return ruta.fulfill({ body: archivos.get(id)!.contenido });
      if (req.method() === "POST" && url.pathname === "/drive/v3/files") {
        carpetas.push(req.postDataJSON().name);
        return ruta.fulfill({ json: { id: "carpeta" + carpetas.length } });
      }
      if (q.get("uploadType") === "resumable") {
        expect(req.postDataJSON().appProperties.libroId).toMatch(/^[a-f0-9]{64}$/);
        return ruta.fulfill({ headers: {
          location: origen + "/upload/drive/v3/files?sesion=1", "access-control-expose-headers": "Location",
        } });
      }
      if (req.method() === "PUT") {
        expect(req.postDataBuffer()?.length).toBe(readFileSync(archivo).length);
        subidas++;
        return ruta.fulfill({ json: { id: "epub" } });
      }
      const nuevo = req.method() === "POST";
      const partes = req.postData()!.split(/\r\n--[^\r]+/);
      const clave = nuevo ? "id" + archivos.size : id;
      const name = nuevo ? JSON.parse(partes[0].split("\r\n\r\n")[1]).name : archivos.get(id)!.name;
      const contenido = nuevo ? partes[1].split("\r\n\r\n")[1] : req.postData()!;
      const ficha = { id: clave, name, modifiedTime: String(++reloj) };
      archivos.set(clave, { ...ficha, contenido });
      return ruta.fulfill({ json: ficha });
    });
  }
  return { conectar, archivos, carpetas, descargas: () => descargas, subidas: () => subidas,
    red: (disponible: boolean) => { sinRed = !disponible; } };
}

async function activar(page: Page) {
  await page.locator("#btn-drive").click();
  await page.locator("#btn-conectar").click();
  await expect(page.locator("#btn-sincronizar")).toHaveText("Activar sincronización");
  await page.locator("#btn-sincronizar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.");
  await expect(page.locator("#btn-sincronizar")).toHaveText("Sincronizar ahora");
  await page.locator("#btn-cerrar-drive").click();
}

async function cuaderno(page: Page) {
  await page.locator("#btn-notas").click();
  await page.locator("#btn-cuaderno").click();
}

test("sincronizar un libro y su cuaderno con otro perfil, descargar al tocar y volver a leer sin red", async ({ page, context, browser }) => {
  test.setTimeout(75000);
  const drive = crearDrive();
  await drive.conectar(context);
  await page.goto("/");
  await page.locator("#selector").setInputFiles(archivo);
  await expect(page.locator("#progreso")).toContainText("%");
  await cuaderno(page);
  await page.locator("#btn-nueva-entrada").click();
  await page.locator("#lista-cuaderno textarea").fill("Anotado en la tablet");
  await page.locator("#btn-cerrar-cuaderno").click();
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator("foliate-view")).toHaveCount(0);
  await activar(page);
  expect(drive.carpetas).toEqual(["MI lector", "Libros"]);
  expect(drive.subidas()).toBe(1);

  const pc = await browser.newContext({ viewport: { width: 390, height: 760 } });
  try {
    await drive.conectar(pc);
    const otra = await pc.newPage();
    await otra.goto(new URL("/", page.url()).href);
    await activar(otra);
    expect(drive.descargas()).toBe(0);
    const abrir = otra.locator(".libro-abrir");
    await expect(abrir).toHaveAccessibleName(/Descargar y abrir/);
    await abrir.click();
    await expect(otra.locator("#progreso")).toContainText("%");
    expect(drive.descargas()).toBe(1);
    await cuaderno(otra);
    await expect(otra.locator("#lista-cuaderno")).toContainText("Anotado en la tablet");
    await otra.locator("#btn-cerrar-cuaderno").click();
    await otra.locator("#btn-biblioteca").click();
    drive.red(false);
    await abrir.click();
    await expect(otra.locator("#progreso")).toContainText("%");
    await cuaderno(otra);
    await otra.locator("#btn-nueva-entrada").click();
    await otra.locator("#lista-cuaderno textarea").fill("Trabajo sin conexión");
    await otra.locator("#btn-cerrar-cuaderno").click();
    await otra.locator("#btn-biblioteca").click();
    expect(drive.descargas()).toBe(1);
    await otra.locator("#btn-drive").click();
    await otra.locator("#btn-sincronizar").click();
    await expect(otra.locator("#drive-estado")).toContainText("Sin conexión");
    await expect(otra.locator("#drive-detalle")).toContainText("pendientes");
    drive.red(true);
    await otra.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(otra.locator("#drive-estado")).toHaveText("Sincronización completada.");
    await expect(otra.locator("#drive-detalle")).not.toContainText("pendientes");
    expect(drive.subidas()).toBe(1);
    await page.bringToFront();
    await page.reload();
    await page.locator("#btn-drive").click();
    await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.");
    await page.locator("#btn-cerrar-drive").click();
    await page.locator(".libro-abrir").click();
    await cuaderno(page);
    await expect(page.locator("#lista-cuaderno")).toContainText("Trabajo sin conexión");
    await expect(page.locator("#lista-cuaderno li")).toHaveCount(2);
  } finally {
    await pc.close();
  }
});

test("agrupa cambios sin pulsar el botón y permite elegir otra versión de una nota", async ({ page, context }) => {
  test.setTimeout(60000);
  const drive = crearDrive();
  await drive.conectar(context);
  await page.goto("/");
  await activar(page);
  await page.locator("#selector").setInputFiles(archivo);
  await expect(page.locator("#progreso")).toContainText("%");
  await cuaderno(page);
  await page.locator("#btn-nueva-entrada").click();
  await page.locator("#lista-cuaderno textarea").fill("Versión del PC");
  await page.locator("#btn-cerrar-cuaderno").click();
  await page.locator("#btn-biblioteca").click();
  const propio = () => [...drive.archivos.values()].find(f => f.name.startsWith("notas/") && f.id !== "otra");
  await expect.poll(() => propio()?.contenido, { timeout: 20000 }).toContain("Versión del PC");
  const copia = JSON.parse(propio()!.contenido);
  copia.dispositivoId = "tablet";
  copia.registros[0].contenido = "Versión de la tablet";
  drive.archivos.set("otra", {
    id: "otra", name: "notas/" + copia.libroId + "/tablet.json", modifiedTime: "nueva",
    contenido: JSON.stringify(copia),
  });
  await page.locator("#btn-drive").click();
  await page.locator("#btn-sincronizar").click();
  const conflicto = page.locator("#drive-conflictos");
  await conflicto.locator("summary").click();
  await expect(conflicto).toContainText("Versión del PC");
  await expect(conflicto).toContainText("Versión de la tablet");
  await conflicto.getByText("Versión de la tablet", { exact: false }).locator("+ button").click();
  await expect(conflicto.locator("summary")).toHaveCount(0);
  await page.locator("#btn-sincronizar").click();
  await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.");
  const resuelta = JSON.parse(propio()!.contenido).registros[0];
  expect(resuelta.contenido).toBe("Versión de la tablet");
  expect(resuelta.version).toBe(copia.registros[0].version + 1);
});
