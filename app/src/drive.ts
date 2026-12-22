// Los JSON viven en appDataFolder. Solo los EPUB se ven en MI lector/Libros.
//
// No sabe nada de cómo se inicia sesión: recibe una función que le da un accessToken válido.
// Igual que en google.ts, `pedir` se puede sustituir en las pruebas para simular a Google.
import type { Pedir } from "./google";
import { CARPETA_LIBROS, nombreRespaldo } from "./core/rutas";
import type { Libro } from "./core/modelo";

const API = "https://www.googleapis.com/drive/v3/files";
const API_SUBIDA = "https://www.googleapis.com/upload/drive/v3/files";
const CARPETA = "application/vnd.google-apps.folder";
const EPUB = "application/epub+zip";

function escapar(texto: string) {
  return texto.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export interface ArchivoDrive {
  id: string;
  name: string;
  modifiedTime?: string;
}

export class ErrorSesionDrive extends Error {}

export class Drive {
  constructor(
    private obtenerToken: () => Promise<string>,
    // Envolvemos fetch en una función: el fetch del navegador falla ("Illegal invocation")
    // si se llama como método de otro objeto, que es lo que pasaría con this.pedir(...).
    private pedir: Pedir = (entrada, opciones) => fetch(entrada, opciones),
  ) {}

  // Hace una petición con la llave de acceso y convierte los errores en mensajes claros.
  private async llamar(url: string, opciones: RequestInit = {}): Promise<Response> {
    const token = await this.obtenerToken().catch(error => {
      if (error instanceof TypeError) throw error;
      throw new ErrorSesionDrive("Vuelve a conectar la cuenta de Google.");
    });
    const respuesta = await this.pedir(url, {
      ...opciones,
      headers: { ...(opciones.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
    if (respuesta.status === 401) throw new ErrorSesionDrive("Google ya no acepta la sesión: vuelve a conectar.");
    if (!respuesta.ok) throw new Error(`Drive respondió ${respuesta.status}. Inténtalo de nuevo.`);
    return respuesta;
  }

  async cuenta(): Promise<string> {
    const respuesta = await this.llamar("https://www.googleapis.com/drive/v3/about?fields=user(permissionId)");
    const id = (await respuesta.json()).user?.permissionId;
    if (typeof id !== "string" || !id) throw new Error("No se pudo identificar tu cuenta de Drive.");
    return id;
  }

  // Lista los archivos de la carpeta de la app cuyo nombre empieza por `prefijo`.
  async buscar(prefijo = ""): Promise<ArchivoDrive[]> {
    const archivos = await this.listar("appDataFolder", prefijo ? `name contains '${escapar(prefijo)}'` : "");
    return archivos.filter(f => f.name.startsWith(prefijo));
  }

  private async listar(spaces: "appDataFolder" | "drive", condicion: string): Promise<ArchivoDrive[]> {
    const parametros = new URLSearchParams({
      spaces, q: condicion ? condicion + " and trashed = false" : "trashed = false",
      fields: "nextPageToken,incompleteSearch,files(id,name,modifiedTime)",
      pageSize: "100",
    });
    const archivos: ArchivoDrive[] = [];
    const paginas = new Set<string>();
    for (;;) {
      const respuesta = await this.llamar(`${API}?${parametros}`);
      const { files, nextPageToken, incompleteSearch } = await respuesta.json();
      if (!Array.isArray(files) || incompleteSearch || paginas.has(nextPageToken)) {
        throw new Error("Drive entregó una lista incompleta de archivos.");
      }
      archivos.push(...files);
      if (!nextPageToken) return archivos;
      paginas.add(nextPageToken);
      parametros.set("pageToken", nextPageToken);
    }
  }

  private async carpetaLibros() {
    let padre = "root";
    for (const nombre of CARPETA_LIBROS) {
      const [carpeta] = await this.listar("drive",
        `'${escapar(padre)}' in parents and mimeType = '${CARPETA}' and name = '${escapar(nombre)}'`);
      if (carpeta) padre = carpeta.id;
      else {
        const creada = await this.llamar(API + "?fields=id", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: nombre, mimeType: CARPETA, parents: [padre] }),
        });
        padre = (await creada.json()).id;
      }
    }
    return padre;
  }

  // También encuentra un EPUB renombrado o subido justo antes de perder la conexión.
  async asegurarEpub(libro: Libro, archivo: Blob): Promise<string> {
    const [existente] = await this.listar("drive",
      `appProperties has { key='libroId' and value='${escapar(libro.libroId)}' }`);
    if (existente) return existente.id;
    const padre = await this.carpetaLibros();
    const inicio = await this.llamar(API_SUBIDA + "?uploadType=resumable&fields=id", {
      method: "POST", headers: {
        "Content-Type": "application/json", "X-Upload-Content-Type": EPUB,
        "X-Upload-Content-Length": String(archivo.size),
      },
      body: JSON.stringify({
        name: `${libro.titulo} — ${libro.libroId.slice(0, 8)}.epub`, mimeType: EPUB, parents: [padre],
        appProperties: { libroId: libro.libroId },
      }),
    });
    const destino = inicio.headers.get("Location");
    if (!destino || new URL(destino).origin !== new URL(API_SUBIDA).origin) {
      throw new Error("Drive no inició la subida del libro.");
    }
    const subida = await this.llamar(destino, { method: "PUT", headers: { "Content-Type": EPUB }, body: archivo });
    const id = (await subida.json()).id;
    if (!id) throw new Error("Drive no confirmó la subida del libro.");
    return id;
  }

  async descargarEpub(id: string, signal?: AbortSignal): Promise<Blob> {
    return (await this.llamar(`${API}/${encodeURIComponent(id)}?alt=media`, { signal })).blob();
  }

  // appDataFolder rechaza trashed=true. Renombrar dentro de esa misma carpeta
  // conserva el contenido y el id para restaurarlo y lo retira del inventario activo.
  async archivarDuplicado(id: string, ruta: string): Promise<void> {
    const name = nombreRespaldo(ruta, id);
    const respuesta = await this.llamar(API + "/" + encodeURIComponent(id) + "?fields=id,name", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
    });
    const confirmado = await respuesta.json();
    if (confirmado.id !== id || confirmado.name !== name) throw new Error("No se confirmó el archivo del duplicado.");
  }

  async leerJson<T>(id: string): Promise<T> {
    const respuesta = await this.llamar(`${API}/${encodeURIComponent(id)}?alt=media`);
    return (await respuesta.json()) as T;
  }

  // Crea un archivo nuevo. Drive pide en una sola petición dos partes ("multipart"):
  // primero la ficha del archivo (nombre y carpeta) y después su contenido.
  async crearJson(nombre: string, datos: unknown): Promise<ArchivoDrive> {
    const frontera = `milector-${crypto.randomUUID()}`;
    const ficha = { name: nombre, parents: ["appDataFolder"] };
    const cuerpo = [
      `--${frontera}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      JSON.stringify(ficha),
      `--${frontera}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      JSON.stringify(datos),
      `--${frontera}--`,
      "",
    ].join("\r\n");
    const respuesta = await this.llamar(`${API_SUBIDA}?uploadType=multipart&fields=id,name,modifiedTime`, {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${frontera}` },
      body: cuerpo,
    });
    return (await respuesta.json()) as ArchivoDrive;
  }

  /** Sube una imagen a la carpeta oculta. Como en crearJson, pero la segunda parte no es texto. */
  async crearImagen(nombre: string, imagen: Blob): Promise<ArchivoDrive> {
    const frontera = `milector-${crypto.randomUUID()}`;
    const ficha = JSON.stringify({ name: nombre, parents: ["appDataFolder"] });
    const cuerpo = new Blob([
      `--${frontera}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${ficha}\r\n`,
      `--${frontera}\r\nContent-Type: image/webp\r\n\r\n`, imagen, `\r\n--${frontera}--\r\n`,
    ]);
    const respuesta = await this.llamar(`${API_SUBIDA}?uploadType=multipart&fields=id,name,modifiedTime`, {
      method: "POST", headers: { "Content-Type": `multipart/related; boundary=${frontera}` }, body: cuerpo,
    });
    return (await respuesta.json()) as ArchivoDrive;
  }

  async descargarImagen(id: string): Promise<Blob> {
    const datos = await (await this.llamar(`${API}/${encodeURIComponent(id)}?alt=media`)).arrayBuffer();
    return new Blob([datos], { type: "image/webp" });
  }

  /** Borra para siempre: esta carpeta no tiene papelera. Solo se usa con imágenes ya reemplazadas. */
  async borrar(id: string): Promise<void> {
    await this.llamar(`${API}/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  // Reemplaza el contenido de un archivo que ya existe.
  async actualizarJson(id: string, datos: unknown): Promise<ArchivoDrive> {
    const respuesta = await this.llamar(
      `${API_SUBIDA}/${encodeURIComponent(id)}?uploadType=media&fields=id,name,modifiedTime`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify(datos),
      },
    );
    return (await respuesta.json()) as ArchivoDrive;
  }
}
