// Dos perfiles de Edge, cada uno con sus propias llaves, IndexedDB y lector.
// Solo comparten este Drive simulado. Nunca se abre una cuenta real.
import { mostrarBarras } from "./barras";
import { test, expect, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { crearDrive } from "./drive-simulado";
import { cajon } from "./ayudas-cajon";

const archivo = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));
async function activar(page: Page, conAvisos = false) {
  await page.locator("#sello-drive").click();
  await page.locator("#btn-conectar").click();
  await expect(page.locator("#drive-estado")).toHaveText(
    // Un solo paso conecta y hace la primera sincronización completa: necesita más margen que cada paso suelto.
    conAvisos ? "Sincronización con avisos." : "Sincronización completada.", { timeout: 15_000 });
  await expect(page.locator("#btn-sincronizar")).toHaveText("Sincronizar ahora");
  await page.locator("#btn-cerrar-drive").click();
}

async function cuaderno(page: Page, nueva = false) {
  await cajon(page);
  if (nueva) await page.locator("#btn-cajon-cuaderno").click();
  else await page.locator('.marca-cajon[data-tipo="nota_libro"] .ficha-cajon').first().click();
}

test("el otro perfil descarga solo el libro y puede abrirlo por primera vez sin red", async ({ page, context, browser }) => {
  test.setTimeout(75000);
  const drive = crearDrive();
  await drive.conectar(context);
  await page.goto("/");
  await page.locator("#selector").setInputFiles(archivo);
  await expect(page.locator("#progreso")).toContainText("%");
  await cuaderno(page, true);
  await page.locator("#lista-cuaderno textarea").fill("Anotado en la tablet");
  await page.locator("#btn-cerrar-cuaderno").click();
  await mostrarBarras(page);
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
    await mostrarBarras(otra);
    await otra.locator("#btn-biblioteca").click();
    await abrir.click();
    await expect(otra.locator("#progreso")).toContainText("%");
    await cuaderno(otra, true);
    await otra.locator("#lista-cuaderno textarea").fill("Trabajo sin conexión");
    await otra.locator("#btn-cerrar-cuaderno").click();
    await mostrarBarras(otra);
    await otra.locator("#btn-biblioteca").click();
    expect(drive.descargas()).toBe(1);
    await otra.locator("#sello-drive").click();
    await otra.locator("#btn-sincronizar").click();
    await expect(otra.locator("#drive-estado")).toContainText("Sin conexión");
    await expect(otra.locator("#sello-drive")).toHaveAttribute("data-estado", "sin-conexion");
    await expect(otra.locator("#drive-detalle")).toContainText("pendientes");
    drive.red(true);
    await pc.setOffline(false);
    await expect(otra.locator("#drive-estado")).toHaveText("Sincronización completada.");
    await expect(otra.locator("#drive-detalle")).not.toContainText("pendientes");
    expect(drive.subidas()).toBe(1);
    await page.bringToFront();
    await page.reload();
    await page.locator("#sello-drive").click();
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
        await otra.locator("#sello-drive").click();
        await expect(otra.locator("#drive-avisos")).toContainText("No se pudo descargar");
        expect(drive.descargas()).toBe(1);
        await otra.locator("#btn-sincronizar").click();
        await expect(otra.locator("#drive-avisos")).toBeHidden();
        await otra.locator("#btn-cerrar-drive").click();
        await expect(tarjeta).not.toHaveAttribute("data-descarga", /.+/);
        expect(drive.descargas()).toBe(2);
        await tarjeta.locator(".btn-info-libro").click();
        await otra.locator("#btn-quitar-libro").click();
        await otra.locator("#btn-quitar-libro").click();
        await expect(tarjeta).toHaveCount(0);
        await otra.locator("#sello-drive").click();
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

test("marcar un libro como terminado llega al otro dispositivo", async ({ page, context, browser }) => {
  test.setTimeout(60000);
  const drive = crearDrive();
  await drive.conectar(context);
  await escribirSinActivar(page);
  await activar(page);
  await page.locator(".btn-info-libro").click();
  await page.locator("#btn-terminado").click();
  await expect(page.locator("#sello-terminado")).toBeVisible();
  await page.locator("#btn-cerrar-ficha-libro").click();
  await page.locator("#sello-drive").click();
  await page.locator("#btn-sincronizar").click();
  // El panel puede enseñar aún el resultado anterior: se espera a que la ficha salga de la cola.
  await expect.poll(() => page.evaluate(() => new Promise<number>(resolver => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const cola = "pendiente:biblioteca:";
      const claves = bd.result.transaction("datos").objectStore("datos").count(IDBKeyRange.bound(cola, cola + "\uffff"));
      claves.onsuccess = () => resolver(claves.result);
      bd.result.close();
    };
  }))).toBe(0);
  const segundo = await browser.newContext();
  try {
    await drive.conectar(segundo);
    const otra = await segundo.newPage();
    await otra.goto(new URL("/", page.url()).href);
    await activar(otra);
    await expect(otra.locator(".libro")).toHaveAttribute("data-estado", "terminados");
  } finally {
    await segundo.close();
  }
});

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
  await cuaderno(page, true);
  await page.locator("#lista-cuaderno textarea").fill("Versión del PC");
  await page.locator("#btn-cerrar-cuaderno").click();
  await mostrarBarras(page);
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
  await page.locator("#sello-drive").click();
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
  // El color se enseña; su código no le dice nada a nadie.
  await expect(conflicto.locator('.muestra-color[data-color="#112233"]')).toBeVisible();
  await expect(conflicto).not.toContainText("#112233");
  await expect(conflicto).not.toContainText("Versión de la tablet");
});

async function escribirSinActivar(page: Page) {
  await page.goto("/");
  await page.locator("#selector").setInputFiles(archivo);
  await expect(page.locator("#progreso")).toContainText("%");
  await cuaderno(page, true);
  await page.locator("#lista-cuaderno textarea").fill("Esta nota viaja primero");
  await page.locator("#btn-cerrar-cuaderno").click();
  await mostrarBarras(page);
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
    await expect(page.locator("#sello-drive")).toHaveAttribute("data-estado", "revisar");
    await page.locator("#sello-drive").click();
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
        await otra.locator("#sello-drive").click();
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
        await otra.locator("#sello-drive").click();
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
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await activar(page);
  const fecha = (tipo: string) => [...drive.archivos.values()].find(f => f.name.startsWith(tipo + "/"))?.modifiedTime;
  const abrir = async () => {
    await page.locator(".libro-abrir").click();
    await expect(page.locator("#progreso")).toContainText("%");
  };
  const avanzar = async () => {
    const actual = await page.locator("#progreso").innerText();
    await mostrarBarras(page);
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
  await mostrarBarras(page);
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
