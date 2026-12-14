// Pruebas del acceso a Drive y de la prueba de la Fase 0, con un Drive falso en memoria.
import { describe, expect, it } from "vitest";
import { Drive } from "./drive";
import { probarDrive, type RegistroPrueba } from "./fase0";
import type { Pedir } from "./google";

// Simula la API de Drive: guarda archivos en un Map y anota cada petición recibida.
function driveFalso() {
  const archivos = new Map<string, { name: string; contenido: string }>();
  const peticiones: { metodo: string; url: string; auth: string | null }[] = [];
  let siguienteId = 1;

  const pedir: Pedir = async (entrada, opciones = {}) => {
    const url = new URL(String(entrada));
    const metodo = opciones.method ?? "GET";
    const auth = new Headers(opciones.headers).get("Authorization");
    peticiones.push({ metodo, url: url.toString(), auth });
    const json = (datos: unknown) => new Response(JSON.stringify(datos), { status: 200 });

    if (metodo === "GET" && url.pathname === "/drive/v3/files") {
      const prefijo = /name contains '(.*)' and/.exec(url.searchParams.get("q")!)![1];
      const files = [...archivos].filter(([, a]) => a.name.includes(prefijo)).map(([id, a]) => ({ id, name: a.name }));
      return json({ files });
    }
    if (metodo === "GET" && url.searchParams.get("alt") === "media") {
      const id = url.pathname.split("/").pop()!;
      return new Response(archivos.get(id)!.contenido, { status: 200 });
    }
    if (metodo === "POST" && url.pathname === "/upload/drive/v3/files") {
      // El cuerpo multipart trae primero la ficha y luego el contenido.
      const partes = String(opciones.body).split(/\r\n--[^\r]+/);
      const ficha = JSON.parse(partes[0].split("\r\n\r\n")[1]);
      const contenido = partes[1].split("\r\n\r\n")[1];
      const id = `id${siguienteId++}`;
      archivos.set(id, { name: ficha.name, contenido });
      return json({ id, name: ficha.name, parents: ficha.parents });
    }
    if (metodo === "PATCH") {
      const id = url.pathname.split("/").pop()!;
      archivos.get(id)!.contenido = String(opciones.body);
      return json({ id, name: archivos.get(id)!.name });
    }
    return new Response("no simulado", { status: 500 });
  };

  return { archivos, peticiones, pedir };
}

describe("Drive", () => {
  it("crea un JSON en la carpeta oculta de la app y lo vuelve a leer", async () => {
    const falso = driveFalso();
    const drive = new Drive(async () => "TOKEN", falso.pedir);

    const creado = await drive.crearJson("a.json", { hola: "mundo" });
    expect(await drive.leerJson(creado.id)).toEqual({ hola: "mundo" });

    const subida = falso.peticiones[0];
    expect(subida.url).toContain("uploadType=multipart");
    expect(subida.auth).toBe("Bearer TOKEN");
    expect((creado as unknown as { parents: string[] }).parents).toEqual(["appDataFolder"]);
  });

  it("busca solo en appDataFolder y filtra por prefijo", async () => {
    const falso = driveFalso();
    const drive = new Drive(async () => "T", falso.pedir);
    await drive.crearJson("prueba-1.json", {});
    await drive.crearJson("otro-prueba-2.json", {});

    const encontrados = await drive.buscar("prueba-");
    expect(encontrados.map((a) => a.name)).toEqual(["prueba-1.json"]);
    const busqueda = new URL(falso.peticiones[falso.peticiones.length - 1].url);
    expect(busqueda.searchParams.get("spaces")).toBe("appDataFolder");
  });

  it("explica que hay que reconectar si Google responde 401", async () => {
    const pedir: Pedir = async () => new Response("", { status: 401 });
    const drive = new Drive(async () => "T", pedir);
    await expect(drive.buscar("x")).rejects.toThrow(/vuelve a conectar/);
  });
});

describe("probarDrive (Fase 0)", () => {
  it("cada dispositivo escribe su archivo y ve el de los demás", async () => {
    const falso = driveFalso();
    const drive = new Drive(async () => "T", falso.pedir);

    await probarDrive(drive, "pc-1", "PC", new Date("2026-12-13T10:00:00Z"));
    const vistos = await probarDrive(drive, "tablet-1", "Tablet Android", new Date("2026-12-13T11:00:00Z"));

    expect(falso.archivos.size).toBe(2);
    expect(vistos.map((r) => r.dispositivo)).toEqual(["Tablet Android", "PC"]); // más reciente primero
  });

  it("al repetir, actualiza su propio archivo en vez de crear otro", async () => {
    const falso = driveFalso();
    const drive = new Drive(async () => "T", falso.pedir);

    await probarDrive(drive, "pc-1", "PC");
    const vistos = await probarDrive(drive, "pc-1", "PC");

    expect(falso.archivos.size).toBe(1);
    expect((vistos[0] as RegistroPrueba).veces).toBe(2);
  });
});
