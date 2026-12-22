// Pruebas del acceso a Drive, con un Drive falso en memoria.
import { describe, expect, it } from "vitest";
import { Drive } from "./drive";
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
  it("sube una imagen sin alterarla y sabe retirarla", async () => {
    const bytes = new Uint8Array([0, 13, 10, 255, 128]);
    const pedidas: { metodo: string; url: string; cuerpo?: Uint8Array }[] = [];
    const drive = new Drive(async () => "TOKEN", async (url, opciones = {}) => {
      const cuerpo = opciones.body instanceof Blob ? new Uint8Array(await new Response(opciones.body).arrayBuffer()) : undefined;
      pedidas.push({ metodo: opciones.method ?? "GET", url: String(url), cuerpo });
      return new Response(opciones.method === "DELETE" ? null : JSON.stringify({ id: "i1", name: "a.webp" }),
        { status: opciones.method === "DELETE" ? 204 : 200 });
    });
    expect((await drive.crearImagen("a.webp", new Blob([bytes]))).id).toBe("i1");
    const { cuerpo } = pedidas[0];
    const texto = new TextDecoder("latin1").decode(cuerpo);
    expect(texto).toContain('{"name":"a.webp","parents":["appDataFolder"]}');
    const inicio = texto.indexOf("image/webp\r\n\r\n") + "image/webp\r\n\r\n".length;
    expect([...cuerpo!.slice(inicio, inicio + bytes.length)]).toEqual([...bytes]);
    await drive.borrar("i1");
    expect(pedidas[1]).toMatchObject({ metodo: "DELETE", url: "https://www.googleapis.com/drive/v3/files/i1" });
  });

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

describe("un archivo por dispositivo", () => {
  it("al repetir, actualiza su propio archivo en vez de crear otro", async () => {
    const falso = driveFalso();
    const drive = new Drive(async () => "T", falso.pedir);

    const pc = await drive.crearJson("progreso/pc.json", { veces: 1 });
    const tablet = await drive.crearJson("progreso/tablet.json", { veces: 1 });
    await drive.actualizarJson(pc.id, { veces: 2 });

    expect(falso.archivos.size).toBe(2);
    expect(await drive.leerJson(pc.id)).toEqual({ veces: 2 });
    expect(await drive.leerJson(tablet.id)).toEqual({ veces: 1 });
  });
});
