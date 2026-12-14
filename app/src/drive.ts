// Acceso mínimo a Google Drive: leer y escribir archivos JSON en la carpeta oculta de la app
// ("appDataFolder"). Esa carpeta no aparece en tu Drive normal y solo MI lector puede verla.
//
// No sabe nada de cómo se inicia sesión: recibe una función que le da un accessToken válido.
// Igual que en google.ts, `pedir` se puede sustituir en las pruebas para simular a Google.
import type { Pedir } from "./google";

const API = "https://www.googleapis.com/drive/v3/files";
const API_SUBIDA = "https://www.googleapis.com/upload/drive/v3/files";

export interface ArchivoDrive {
  id: string;
  name: string;
  modifiedTime?: string;
}

export class Drive {
  constructor(
    private obtenerToken: () => Promise<string>,
    // Envolvemos fetch en una función: el fetch del navegador falla ("Illegal invocation")
    // si se llama como método de otro objeto, que es lo que pasaría con this.pedir(...).
    private pedir: Pedir = (entrada, opciones) => fetch(entrada, opciones),
  ) {}

  // Hace una petición con la llave de acceso y convierte los errores en mensajes claros.
  private async llamar(url: string, opciones: RequestInit = {}): Promise<Response> {
    const token = await this.obtenerToken();
    const respuesta = await this.pedir(url, {
      ...opciones,
      headers: { ...(opciones.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
    if (respuesta.status === 401) throw new Error("Google ya no acepta la sesión: vuelve a conectar.");
    if (!respuesta.ok) throw new Error(`Drive respondió ${respuesta.status}: ${await respuesta.text()}`);
    return respuesta;
  }

  // Lista los archivos de la carpeta de la app cuyo nombre empieza por `prefijo`.
  async buscar(prefijo: string): Promise<ArchivoDrive[]> {
    // En las consultas de Drive las comillas simples van escapadas con barra invertida.
    const seguro = prefijo.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const parametros = new URLSearchParams({
      spaces: "appDataFolder",
      q: `name contains '${seguro}' and trashed = false`,
      fields: "files(id,name,modifiedTime)",
      pageSize: "100",
    });
    const respuesta = await this.llamar(`${API}?${parametros}`);
    const datos = (await respuesta.json()) as { files: ArchivoDrive[] };
    // "contains" busca en cualquier parte del nombre; nos quedamos con los que empiezan por el prefijo.
    return datos.files.filter((f) => f.name.startsWith(prefijo));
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
