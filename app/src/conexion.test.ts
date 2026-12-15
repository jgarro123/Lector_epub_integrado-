// Pruebas de la conexión con Google de principio a fin, con Google simulado y la base de datos
// del navegador imitada en memoria.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { ConexionGoogle, type ObtenerRetorno } from "./conexion";
import { borrarSesion, cargarSesion, guardarSesion, obtenerDispositivoId } from "./almacen";
import type { Pedir } from "./google";

const config = { clientId: "id-prueba", clientSecret: "secreto-prueba" };

// Simula el navegador: "Google" devuelve un código y el mismo state que recibió.
const retornoFalso: ObtenerRetorno = async (urlPara) => {
  const redirectUri = "http://127.0.0.1:5000";
  const estado = new URL(urlPara(redirectUri)).searchParams.get("state");
  return { redirectUri, urlRetorno: `${redirectUri}/?code=COD&state=${estado}` };
};

// Simula el servidor de tokens de Google y anota qué se le pidió.
function googleFalso() {
  const llamadas: { url: string; cuerpo: URLSearchParams }[] = [];
  let numero = 0;
  const pedir: Pedir = async (url, opciones = {}) => {
    llamadas.push({ url: String(url), cuerpo: new URLSearchParams(String(opciones.body)) });
    numero++;
    return new Response(
      JSON.stringify({ access_token: `A${numero}`, refresh_token: "R1", expires_in: 3600 }),
      { status: 200 },
    );
  };
  return { llamadas, pedir };
}

beforeEach(() => borrarSesion());

describe("ConexionGoogle", () => {
  it("al conectar guarda la sesión en el dispositivo", async () => {
    const google = googleFalso();
    const conexion = new ConexionGoogle(config, retornoFalso, google.pedir, () => 0);

    expect(await conexion.conectada()).toBe(false);
    await conexion.conectar();

    expect(await conexion.conectada()).toBe(true);
    expect((await cargarSesion())?.refreshToken).toBe("R1");
    expect(google.llamadas[0].cuerpo.get("code")).toBe("COD");
  });

  it("usa el token guardado mientras sirve y lo renueva cuando caduca", async () => {
    const google = googleFalso();
    let ahora = 0;
    const conexion = new ConexionGoogle(config, retornoFalso, google.pedir, () => ahora);
    await conexion.conectar(); // entrega A1, válido una hora

    expect(await conexion.token()).toBe("A1");
    ahora = 2 * 3_600_000; // dos horas después
    expect(await conexion.token()).toBe("A2");
    expect(google.llamadas[google.llamadas.length - 1].cuerpo.get("grant_type")).toBe("refresh_token");
  });

  it("renueva una sola vez si varias descargas comienzan con la sesión caducada", async () => {
    const google = googleFalso();
    await guardarSesion({ accessToken: "A", refreshToken: "R9", expiraEn: 0 });
    const conexion = new ConexionGoogle(config, retornoFalso, google.pedir);
    expect(await Promise.all([conexion.token(), conexion.token(), conexion.token()])).toEqual(["A1", "A1", "A1"]);
    expect(google.llamadas).toHaveLength(1);
  });

  it("al desconectar anula el permiso en Google y borra las llaves locales", async () => {
    const google = googleFalso();
    const conexion = new ConexionGoogle(config, retornoFalso, google.pedir);
    await guardarSesion({ accessToken: "A", refreshToken: "R9", expiraEn: Date.now() + 3_600_000 });

    await conexion.desconectar();

    expect(google.llamadas[0].url).toBe("https://oauth2.googleapis.com/revoke");
    expect(google.llamadas[0].cuerpo.get("token")).toBe("R9");
    expect(await conexion.conectada()).toBe(false);
  });

  it("sin sesión, pedir un token da un error claro", async () => {
    const conexion = new ConexionGoogle(config, retornoFalso, googleFalso().pedir);
    await expect(conexion.token()).rejects.toThrow(/conecta primero/);
  });
});

describe("obtenerDispositivoId", () => {
  it("se crea una vez y después siempre es el mismo", async () => {
    const primero = await obtenerDispositivoId();
    expect(primero).toMatch(/^[0-9a-f-]{36}$/);
    expect(await obtenerDispositivoId()).toBe(primero);
  });
});
