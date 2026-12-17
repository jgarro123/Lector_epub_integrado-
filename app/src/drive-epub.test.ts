// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Drive } from "./drive";

const libro = {
  libroId: "12345678abcd", nombreArchivo: "libro.epub", titulo: "Libro", autor: "",
  tamano: 3, anadidoEn: "2026-12-14T10:00:00Z", schemaVersion: 1,
};
const json = (datos: unknown) => Response.json(datos);
const token = async () => "prueba";

describe("Acceso a Drive en la fase 4", () => {
  it("archiva un duplicado de appDataFolder de forma reversible cambiando solo el nombre", async () => {
    const drive = new Drive(token, async (url, opciones) => {
      expect(new URL(String(url)).pathname).toBe("/drive/v3/files/b");
      expect(opciones?.method).toBe("PATCH");
      const cambio = JSON.parse(String(opciones?.body));
      expect(cambio).toEqual({ name: "respaldos/duplicados/notas_libro_pc.json.b.json" });
      return json({ id: "b", ...cambio });
    });
    await drive.archivarDuplicado("b", "notas/libro/pc.json");
  });
  it("recorre todas las páginas incluso si una intermedia llega vacía", async () => {
    const pagina = [{ id: "1", name: "biblioteca/a.json", modifiedTime: "t1" }];
    const otra = [{ id: "2", name: "notas/b/c.json", modifiedTime: "t2" }];
    const drive = new Drive(token, async url => {
      const params = new URL(String(url)).searchParams;
      expect(params.get("q")).toBe("trashed = false");
      expect(params.get("spaces")).toBe("appDataFolder");
      expect(params.get("fields")).toContain("nextPageToken");
      switch (params.get("pageToken")) {
        case null: return json({ files: pagina, nextPageToken: "dos" });
        case "dos": return json({ files: [], nextPageToken: "tres" });
        default: return json({ files: otra });
      }
    });
    expect(await drive.buscar()).toEqual([...pagina, ...otra]);
  });

  it.each([{ incompleteSearch: true }, { nextPageToken: "repetido" }])(
    "no da por completa una lista parcial (%#)", async datos => {
      const drive = new Drive(token, async () => json({ files: [], ...datos }));
      await expect(drive.buscar()).rejects.toThrow(/incompleta/);
    });

  it("encuentra el EPUB por huella si alguien le cambió el nombre o se perdió la respuesta", async () => {
    const drive = new Drive(token, async (url, opciones) => {
      expect(opciones?.method).toBeUndefined();
      const p = new URL(String(url)).searchParams;
      expect(p.get("spaces")).toBe("drive");
      expect(p.get("q")).toContain("appProperties has { key='libroId' and value='12345678abcd' }");
      return json({ files: [{ id: "ya-existe", name: "otro.epub" }] });
    });
    expect(await drive.asegurarEpub(libro, new Blob())).toBe("ya-existe");
  });

  it("reutiliza las carpetas, envía el EPUB sin transformarlo y descarga los bytes correctos", async () => {
    const sesion = "https://www.googleapis.com/upload/drive/v3/files?sesion=simulada";
    const epub = new Blob([new Uint8Array([0, 5, 255])]);
    const drive = new Drive(token, async (entrada, opciones) => {
      const url = new URL(String(entrada));
      expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer prueba");
      if (url.searchParams.get("alt") === "media") return new Response(epub);
      if (opciones?.method === "PUT") {
        expect(url.href).toBe(sesion);
        expect(opciones.body).toBe(epub);
        return json({ id: "epub" });
      }
      if (opciones?.method === "POST") {
        expect(url.searchParams.get("uploadType")).toBe("resumable");
        expect(JSON.parse(String(opciones.body))).toMatchObject({
          name: "Libro — 12345678.epub", parents: ["libros"], appProperties: { libroId: libro.libroId },
        });
        return new Response(null, { headers: { Location: sesion } });
      }
      const filtro = url.searchParams.get("q")!;
      if (filtro.includes("appProperties")) return json({ files: [] });
      if (filtro.includes("'root' in parents")) return json({ files: [{ id: "raiz" }] });
      expect(filtro).toContain("'raiz' in parents");
      return json({ files: [{ id: "libros" }] });
    });
    const id = await drive.asegurarEpub(libro, epub);
    expect(id).toBe("epub");
    expect(await (await drive.descargarEpub(id)).arrayBuffer()).toEqual(await epub.arrayBuffer());
  });

  it("no envía el archivo ni la autorización a otro origen", async () => {
    const drive = new Drive(token, async (url, opciones) => {
      expect(new URL(String(url)).hostname).toBe("www.googleapis.com");
      if (opciones?.method === "POST") return new Response(null, { headers: { Location: "https://example.org" } });
      return json({ files: String(url).includes("appProperties") ? [] : [{ id: "carpeta" }] });
    });
    await expect(drive.asegurarEpub(libro, new Blob())).rejects.toThrow(/no inició/);
  });

  it("requiere una identidad de cuenta antes de sincronizar", async () => {
    const drive = new Drive(token, async () => json({ user: {} }));
    await expect(drive.cuenta()).rejects.toThrow(/identificar/);
  });
});
