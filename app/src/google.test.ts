// Pruebas del protocolo de inicio de sesión. Google se simula con una función `pedir` falsa.
import { describe, expect, it, vi } from "vitest";
import {
  calcularReto,
  canjearCodigo,
  leerRetorno,
  renovarSesion,
  sesionVigente,
  urlAutorizacion,
  type Pedir,
} from "./google";

const config = { clientId: "id-prueba.apps.googleusercontent.com", clientSecret: "secreto-prueba" };

// Crea un `pedir` falso que responde siempre lo mismo y recuerda con qué se le llamó.
function pedirFalso(estado: number, cuerpo: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(cuerpo), { status: estado })) as unknown as Pedir &
    ReturnType<typeof vi.fn>;
}

describe("calcularReto", () => {
  it("coincide con el ejemplo oficial del estándar PKCE (RFC 7636)", async () => {
    expect(await calcularReto("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
});

describe("urlAutorizacion", () => {
  it("lleva el reto, el estado, la dirección de retorno y solo los permisos de la app", () => {
    const url = new URL(urlAutorizacion(config, "http://127.0.0.1:5000", "reto1", "estado1"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const p = url.searchParams;
    expect(p.get("client_id")).toBe(config.clientId);
    expect(p.get("redirect_uri")).toBe("http://127.0.0.1:5000");
    expect(p.get("code_challenge")).toBe("reto1");
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("state")).toBe("estado1");
    expect(p.get("access_type")).toBe("offline");
    expect(p.get("scope")).toBe(
      "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata",
    );
    // El secreto nunca viaja en la URL del navegador.
    expect(url.toString()).not.toContain(config.clientSecret);
  });
});

describe("leerRetorno", () => {
  it("devuelve el código cuando el estado coincide", () => {
    expect(leerRetorno("http://127.0.0.1:5000/?state=abc&code=COD", "abc")).toBe("COD");
  });
  it("rechaza una respuesta con otro estado", () => {
    expect(() => leerRetorno("http://127.0.0.1:5000/?state=otro&code=COD", "abc")).toThrow(/state/);
  });
  it("explica cuando la persona cancela", () => {
    expect(() => leerRetorno("http://127.0.0.1:5000/?error=access_denied&state=abc", "abc")).toThrow(
      /Cancelaste/,
    );
  });
  it("falla si no hay código", () => {
    expect(() => leerRetorno("http://127.0.0.1:5000/?state=abc", "abc")).toThrow(/código/);
  });
});

describe("canjearCodigo", () => {
  it("envía código, verificador y credencial, y calcula cuándo caduca", async () => {
    const pedir = pedirFalso(200, { access_token: "A1", refresh_token: "R1", expires_in: 3600 });
    const sesion = await canjearCodigo(config, "COD", "VERIF", "http://127.0.0.1:5000", pedir, 1_000);

    expect(sesion).toEqual({ accessToken: "A1", refreshToken: "R1", expiraEn: 1_000 + 3_600_000 });
    const [url, opciones] = pedir.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(opciones.method).toBe("POST");
    const cuerpo = new URLSearchParams(opciones.body as string);
    expect(cuerpo.get("grant_type")).toBe("authorization_code");
    expect(cuerpo.get("code")).toBe("COD");
    expect(cuerpo.get("code_verifier")).toBe("VERIF");
    expect(cuerpo.get("redirect_uri")).toBe("http://127.0.0.1:5000");
  });

  it("muestra el motivo cuando Google rechaza", async () => {
    const pedir = pedirFalso(400, { error: "invalid_grant", error_description: "Bad Request" });
    await expect(canjearCodigo(config, "COD", "V", "http://x", pedir)).rejects.toThrow(/Bad Request/);
  });

  it("falla si Google no entrega refreshToken", async () => {
    const pedir = pedirFalso(200, { access_token: "A1", expires_in: 3600 });
    await expect(canjearCodigo(config, "COD", "V", "http://x", pedir)).rejects.toThrow(/refreshToken/);
  });
});

describe("renovarSesion", () => {
  it("conserva el refreshToken anterior si Google no manda uno nuevo", async () => {
    const pedir = pedirFalso(200, { access_token: "A2", expires_in: 3600 });
    const sesion = await renovarSesion(config, "R1", pedir, 0);
    expect(sesion.accessToken).toBe("A2");
    expect(sesion.refreshToken).toBe("R1");
    const cuerpo = new URLSearchParams((pedir.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(cuerpo.get("grant_type")).toBe("refresh_token");
  });
});

describe("sesionVigente", () => {
  const sesion = { accessToken: "A", refreshToken: "R", expiraEn: 10 * 60_000 };
  it("sirve si falta más de un minuto para caducar", () => {
    expect(sesionVigente(sesion, 5 * 60_000)).toBe(true);
  });
  it("se da por caducada en el último minuto", () => {
    expect(sesionVigente(sesion, 9.5 * 60_000)).toBe(false);
  });
});
