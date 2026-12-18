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
  let errorEpub = false;
  let fallarDescarga = false;
  let esperaDescarga: Promise<void> | undefined;
  let consultas = 0;
  let esperaAvance: Promise<void> | undefined;
  const avances: string[] = [];
  async function conectar(context: BrowserContext) {
    await context.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "{}" }));
    await context.route("https://accounts.google.com/**", ruta => {
      const q = new URL(ruta.request().url()).searchParams;
      const location = q.get("redirect_uri") + "?state=" + q.get("state") + "&code=simulado";
      return ruta.fulfill({ status: 302, headers: { location } });
    });
    await context.route("https://oauth2.googleapis.com/**", r =>
      r.fulfill({ json: { access_token: "A", refresh_token: "R", expires_in: 3600 } }));
    await context.route(origen + "/**", async ruta => {
      if (sinRed) return ruta.abort("internetdisconnected");
      const req = ruta.request();
      const url = new URL(req.url());
      const id = url.pathname.split("/").pop()!;
      const q = url.searchParams;
      if (id === "about") return ruta.fulfill({ json: { user: { permissionId: "mi-cuenta" } } });
      if (req.method() === "GET" && id === "files") {
        if (q.get("spaces") === "appDataFolder") consultas++;
        const files = q.get("spaces") === "appDataFolder" ? [...archivos.values()].map(
          ({ id, name, modifiedTime }) => ({ id, name, modifiedTime })) : [];
        return ruta.fulfill({ json: { files } });
      }
      if (req.method() === "GET" && id === "epub") {
        descargas++;
        if (fallarDescarga) {
          fallarDescarga = false;
          return ruta.fulfill({ status: 500, body: "error simulado" });
        }
        if (esperaDescarga) await esperaDescarga;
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
        if (errorEpub) return ruta.fulfill({ status: 500, body: "error simulado" });
        expect(req.postDataBuffer()?.length).toBe(readFileSync(archivo).length);
        subidas++;
        return ruta.fulfill({ json: { id: "epub" } });
      }
      const nuevo = req.method() === "POST";
      const partes = req.postData()!.split(/\r\n--[^\r]+/);
      const clave = nuevo ? "id" + archivos.size : id;
      const name = nuevo ? JSON.parse(partes[0].split("\r\n\r\n")[1]).name : archivos.get(id)!.name;
      const contenido = nuevo ? partes[1].split("\r\n\r\n")[1] : req.postData()!;
      if (name.startsWith("progreso/")) {
        avances.push(contenido);
        if (esperaAvance) {
          const espera = esperaAvance;
          esperaAvance = undefined;
          await espera;
        }
      }
      const ficha = { id: clave, name, modifiedTime: String(++reloj) };
      archivos.set(clave, { ...ficha, contenido });
      return ruta.fulfill({ json: ficha });
    });
  }
  return { conectar, archivos, carpetas, descargas: () => descargas, subidas: () => subidas,
    fallarDescargaUnaVez: () => { fallarDescarga = true; },
    demorarDescarga: (espera: Promise<void>) => { esperaDescarga = espera; },
    avances, demorarAvance: (espera: Promise<void>) => { esperaAvance = espera; },
    fallarEpub: (valor: boolean) => { errorEpub = valor; }, consultas: () => consultas,
    red: (disponible: boolean) => { sinRed = !disponible; } };
}

async function activar(page: Page, conAvisos = false) {
  await page.locator("#btn-drive").click();
  await page.locator("#btn-conectar").click();
  await expect(page.locator("#btn-sincronizar")).toHaveText("Activar sincronización");
  await page.locator("#btn-sincronizar").click();
  await expect(page.locator("#drive-estado")).toHaveText(conAvisos ? "Sincronización con avisos." : "Sincronización completada.");
  await expect(page.locator("#btn-sincronizar")).toHaveText("Sincronizar ahora");
  await page.locator("#btn-cerrar-drive").click();
}

async function cuaderno(page: Page) {
  await page.locator("#btn-notas").click();
  await page.locator("#btn-cuaderno").click();
}

test("el otro perfil descarga solo el libro y puede abrirlo por primera vez sin red", async ({ page, context, browser }) => {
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
    const abrir = otra.locator(".libro-abrir");
    await expect(otra.locator(".libro:not([data-descarga])")).toHaveCount(1);
    expect(drive.descargas()).toBe(1);
    // En Tauri los módulos de la app (incluido el paginador de Foliate)
    // se leen del paquete local. En esta prueba solo Vite hace ese papel.
    await pc.route(new URL(otra.url()).origin + "/**", async ruta => {
      if (ruta.request().resourceType() !== "script") return ruta.continue();
      return ruta.fulfill({ response: await ruta.fetch() });
    });
    drive.red(false);
    await pc.setOffline(true);
    await abrir.click();
    await expect(otra.locator("#progreso")).toContainText("%");
    expect(drive.descargas()).toBe(1);
    await cuaderno(otra);
    await expect(otra.locator("#lista-cuaderno")).toContainText("Anotado en la tablet");
    await otra.locator("#btn-cerrar-cuaderno").click();
    await otra.locator("#btn-biblioteca").click();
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
    await pc.setOffline(false);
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

for (const intento of ["reintento", "prioridad"]) {
  test("descarga automática en dos perfiles con " + intento, async ({ page, context, browser }) => {
    test.setTimeout(60000);
    const drive = crearDrive();
    await drive.conectar(context);
    await escribirSinActivar(page);
    await activar(page);
    const segundo = await browser.newContext();
    let soltar!: () => void;
    const espera = new Promise<void>(resolver => { soltar = resolver; });
    try {
      await drive.conectar(segundo);
      const otra = await segundo.newPage();
      await otra.goto(new URL("/", page.url()).href);
      if (intento === "reintento") drive.fallarDescargaUnaVez();
      else drive.demorarDescarga(espera);
      await activar(otra);
      const tarjeta = otra.locator(".libro");
      await expect.poll(() => notasGuardadas(otra)).toEqual(["Esta nota viaja primero"]);
      if (intento === "reintento") {
        await expect(tarjeta).toHaveAttribute("data-descarga", "error");
        await otra.locator("#btn-drive").click();
        await expect(otra.locator("#drive-avisos")).toContainText("No se pudo descargar");
        expect(drive.descargas()).toBe(1);
        await otra.locator("#btn-sincronizar").click();
        await expect(otra.locator("#drive-avisos")).toBeHidden();
        await otra.locator("#btn-cerrar-drive").click();
        await expect(tarjeta).not.toHaveAttribute("data-descarga", /.+/);
        expect(drive.descargas()).toBe(2);
        await tarjeta.locator(".libro-quitar").click();
        await tarjeta.locator(".libro-quitar").click();
        await expect(tarjeta).toHaveCount(0);
        await otra.locator("#btn-drive").click();
        const consultas = drive.consultas();
        await otra.locator("#btn-sincronizar").click();
        await expect.poll(() => drive.consultas()).toBeGreaterThan(consultas);
        await expect(otra.locator("#btn-sincronizar")).toBeEnabled();
        await expect(tarjeta).toHaveCount(0);
        expect(drive.descargas()).toBe(2);
      } else {
        await expect(tarjeta).toHaveAttribute("data-descarga", "descargando");
        const abrir = tarjeta.locator(".libro-abrir");
        await expect(abrir).toHaveAccessibleName(/Descargar y abrir/);
        await abrir.click();
        await expect(otra.locator("#estado-libro")).toContainText("Descargando");
        soltar();
        await expect(otra.locator("#progreso")).toContainText("%");
        expect(drive.descargas()).toBe(1);
      }
      expect(drive.subidas()).toBe(1);
    } finally {
      soltar();
      await segundo.close();
    }
  });
}

test("al ocultar la app se interrumpe el EPUB y al volver se descarga sin tocarlo", async ({ page, context, browser }) => {
  test.setTimeout(60000);
  const drive = crearDrive();
  await drive.conectar(context);
  await escribirSinActivar(page);
  await activar(page);
  const segundo = await browser.newContext();
  let soltar!: () => void;
  drive.demorarDescarga(new Promise<void>(resolver => { soltar = resolver; }));
  try {
    await drive.conectar(segundo);
    const otra = await segundo.newPage();
    await otra.goto(new URL("/", page.url()).href);
    const ocultar = (oculta: boolean) => otra.evaluate(valor => {
      Object.defineProperty(document, "hidden", { configurable: true, value: valor });
      document.dispatchEvent(new Event("visibilitychange"));
    }, oculta);
    await activar(otra);
    await expect.poll(drive.descargas).toBe(1);
    const tarjeta = otra.locator(".libro");
    await ocultar(true);
    await expect(tarjeta).toHaveAttribute("data-descarga", "pendiente");
    soltar();
    expect(drive.descargas()).toBe(1);
    await ocultar(false);
    await expect(otra.locator(".libro:not([data-descarga])")).toHaveCount(1);
    await expect(otra.locator("#drive-avisos")).toBeEmpty();
    expect(drive.descargas()).toBe(2);
  } finally {
    soltar();
    await segundo.close();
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

  // Si solo cambió el color, se puede elegir sin releer dos veces el texto.
  const aspecto = JSON.parse(propio()!.contenido);
  aspecto.dispositivoId = "tablet";
  aspecto.registros[0].color = "#112233";
  drive.archivos.set("otra", {
    ...drive.archivos.get("otra")!, modifiedTime: "color", contenido: JSON.stringify(aspecto),
  });
  await page.locator("#btn-sincronizar").click();
  await conflicto.locator("summary").click();
  await expect(conflicto).toContainText("#112233");
  await expect(conflicto).not.toContainText("Versión de la tablet");
});

async function escribirSinActivar(page: Page) {
  await page.goto("/");
  await page.locator("#selector").setInputFiles(archivo);
  await expect(page.locator("#progreso")).toContainText("%");
  await cuaderno(page);
  await page.locator("#btn-nueva-entrada").click();
  await page.locator("#lista-cuaderno textarea").fill("Esta nota viaja primero");
  await page.locator("#btn-cerrar-cuaderno").click();
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator(".libro-abrir")).toBeVisible();
}

async function notasGuardadas(page: Page) {
  return page.evaluate(() => new Promise<string[]>((resolver, rechazar) => {
    const peticion = indexedDB.open("mi-lector");
    peticion.onerror = () => rechazar(peticion.error);
    peticion.onsuccess = () => {
      const bd = peticion.result;
      const consulta = bd.transaction("notas").objectStore("notas").getAll();
      consulta.onsuccess = () => resolver(consulta.result.map(n => n.contenido));
      consulta.onerror = () => rechazar(consulta.error);
      bd.close();
    };
  }));
}

for (const falla of ["JSON dañado", "subida EPUB 500"]) {
  test("dos perfiles intercambian notas incluso con " + falla, async ({ page, context, browser }) => {
    test.setTimeout(65000);
    const drive = crearDrive();
    const corrupto = falla === "JSON dañado";
    if (corrupto) {
      drive.archivos.set("roto", { id: "roto", name: "notas/otro/claude.json", modifiedTime: "1", contenido: "{" });
    } else drive.fallarEpub(true);
    await drive.conectar(context);
    await escribirSinActivar(page);
    await activar(page, true);
    await page.locator("#btn-drive").click();
    await expect(page.locator("#drive-avisos")).toContainText(corrupto ? "notas/otro/claude.json" : "No se pudo subir «Libro de prueba»");
    expect([...drive.archivos.values()].some(f => f.name.startsWith("notas/") && f.contenido.includes("viaja primero"))).toBe(true);
    const segundo = await browser.newContext();
    try {
      await drive.conectar(segundo);
      const otra = await segundo.newPage();
      await otra.goto(new URL("/", page.url()).href);
      await activar(otra, corrupto);
      await expect.poll(() => notasGuardadas(otra)).toEqual(["Esta nota viaja primero"]);
      if (corrupto) {
        await otra.locator("#btn-drive").click();
        await expect(otra.locator("#drive-avisos")).toContainText("JSON está dañado");
        expect(drive.archivos.get("roto")?.contenido).toBe("{");
        await otra.locator("#btn-cerrar-drive").click();
      } else {
        await expect(otra.locator(".libro-abrir")).toHaveCount(0);
        expect([...drive.archivos.values()].some(f => f.name.startsWith("biblioteca/"))).toBe(false);
        drive.fallarEpub(false);
        await page.locator("#btn-sincronizar").click();
        await expect(page.locator("#drive-estado")).toHaveText("Sincronización completada.");
        await expect(page.locator("#drive-avisos")).toBeHidden();
        await otra.locator("#btn-drive").click();
        await otra.locator("#btn-sincronizar").click();
        await expect(otra.locator(".libro-abrir")).toHaveCount(1);
        await otra.locator("#btn-cerrar-drive").click();
      }
      await otra.locator(".libro-abrir").click();
      await expect(otra.locator("#progreso")).toContainText("%");
      await cuaderno(otra);
      await expect(otra.locator("#lista-cuaderno")).toContainText("Esta nota viaja primero");
    } finally {
      await segundo.close();
    }
  });
}

test("el avance viaja al salir del libro, a los tres minutos y al pasar a segundo plano", async ({ page, context }) => {
  test.setTimeout(55000);
  const drive = crearDrive();
  await drive.conectar(context);
  await page.clock.install();
  await page.goto("/");
  await page.locator("#selector").setInputFiles(archivo);
  await expect(page.locator("#progreso")).toContainText("%");
  await page.locator("#btn-biblioteca").click();
  await activar(page);
  const fecha = (tipo: string) => [...drive.archivos.values()].find(f => f.name.startsWith(tipo + "/"))?.modifiedTime;
  const abrir = async () => {
    await page.locator(".libro-abrir").click();
    await expect(page.locator("#progreso")).toContainText("%");
  };
  const avanzar = async () => {
    const actual = await page.locator("#progreso").innerText();
    await page.locator("#btn-siguiente").click();
    await expect(page.locator("#progreso")).not.toHaveText(actual);
  };
  const inicial = fecha("progreso");
  const dias = fecha("lecturas");
  const consultas = drive.consultas();
  await abrir();
  await avanzar();
  await page.clock.fastForward(6000);
  expect(drive.consultas()).toBe(consultas);
  expect(fecha("progreso")).toBe(inicial);
  await page.locator("#btn-biblioteca").click();
  await expect.poll(() => fecha("progreso")).not.toBe(inicial);
  await expect.poll(() => fecha("lecturas")).not.toBe(dias);
  await expect(page.locator("#btn-sincronizar")).toBeEnabled();
  const alCerrar = fecha("progreso");
  await abrir();
  await avanzar();
  // Dejar la escritura periódica en vuelo mientras el lector avanza y se oculta.
  const previos = drive.avances.length;
  let soltar!: () => void;
  drive.demorarAvance(new Promise<void>(resolver => { soltar = resolver; }));
  await page.clock.fastForward(180000);
  try {
    await expect.poll(() => drive.avances.length).toBe(previos + 1);
    await avanzar();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
  } finally {
    soltar();
  }
  await expect.poll(() => fecha("progreso")).not.toBe(alCerrar);
  await expect.poll(() => drive.avances.length, { timeout: 9000 }).toBe(previos + 2);
  const posicion = (i: number) => JSON.parse(drive.avances[i]).registros[0].cfi;
  expect(posicion(previos + 1)).not.toBe(posicion(previos));
  await expect(page.locator("#btn-sincronizar")).toBeEnabled();
});
