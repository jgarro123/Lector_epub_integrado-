import { expect, type BrowserContext } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const archivo = fileURLToPath(new URL("./fixtures/prueba.epub", import.meta.url));
const origen = "https://www.googleapis.com";

export function crearDrive() {
  const archivos = new Map<string, { id: string; name: string; modifiedTime: string; contenido: string | Buffer }>();
  const carpetas: string[] = [];
  let reloj = 0;
  let creados = 0;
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
      if (req.method() === "DELETE") {
        archivos.delete(id);
        return ruta.fulfill({ status: 204 });
      }
      const nuevo = req.method() === "POST";
      // Una imagen no es texto: se separa por bytes para no estropearla.
      const crudo = req.postDataBuffer()!;
      const inicio = crudo.indexOf("Content-Type: image/webp\r\n\r\n");
      if (nuevo && inicio >= 0) {
        const { name } = JSON.parse(crudo.toString("latin1").split("\r\n\r\n")[1].split("\r\n")[0]);
        const ficha = { id: "id" + creados++, name, modifiedTime: String(++reloj) };
        const contenido = crudo.subarray(inicio + 28, crudo.lastIndexOf("\r\n--"));
        archivos.set(ficha.id, { ...ficha, contenido });
        return ruta.fulfill({ json: ficha });
      }
      const partes = req.postData()!.split(/\r\n--[^\r]+/);
      const clave = nuevo ? "id" + creados++ : id;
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
