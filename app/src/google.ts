// Inicio de sesión con Google (OAuth 2.0 con PKCE), sin depender de librerías de Google.
//
// Cómo funciona, en cuatro pasos:
//  1. Inventamos un "verificador" secreto y aleatorio, y calculamos su huella (el "reto").
//  2. Abrimos el navegador en la página de Google con el reto. La persona inicia sesión y acepta.
//  3. Google nos devuelve a una dirección local (http://127.0.0.1:puerto) con un "código".
//  4. Canjeamos código + verificador por los tokens. Como solo nosotros conocemos el verificador,
//     aunque alguien intercepte el código no puede canjearlo (eso es lo que aporta PKCE).
//
// Todo lo que habla con la red recibe la función `pedir` (normalmente `fetch`) como parámetro:
// así las pruebas pueden simular a Google sin internet.

export interface ConfigGoogle {
  clientId: string;
  // Google exige este "secreto" a las apps de escritorio, pero aclara que en apps instaladas
  // no es realmente secreto (va dentro de la app). Lo que protege la cuenta es PKCE + tu permiso.
  clientSecret: string;
}

export interface Sesion {
  accessToken: string; // llave de corta duración (1 hora) para llamar a Drive
  refreshToken: string; // llave duradera para pedir nuevos accessToken sin volver a iniciar sesión
  expiraEn: number; // momento (milisegundos desde 1970) en que caduca el accessToken
}

export type Pedir = typeof fetch;

// Permisos que pedimos: solo los archivos que crea MI lector y su carpeta oculta de datos.
// Ninguno de los dos deja ver el resto de tu Drive.
export const PERMISOS = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.appdata",
];

const URL_AUTORIZACION = "https://accounts.google.com/o/oauth2/v2/auth";
const URL_TOKEN = "https://oauth2.googleapis.com/token";

// Convierte bytes a "base64url": base64 sin relleno y apto para ir en una URL.
function base64url(bytes: Uint8Array): string {
  let texto = "";
  for (const b of bytes) texto += String.fromCharCode(b);
  return btoa(texto).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Cadena aleatoria segura (usa el generador criptográfico del sistema).
export function aleatorio(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

// El reto es la huella SHA-256 del verificador (RFC 7636, método "S256").
export async function calcularReto(verificador: string): Promise<string> {
  const huella = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador));
  return base64url(new Uint8Array(huella));
}

export function urlAutorizacion(
  config: ConfigGoogle,
  redirectUri: string,
  reto: string,
  estado: string,
): string {
  const parametros = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: PERMISOS.join(" "),
    code_challenge: reto,
    code_challenge_method: "S256",
    state: estado, // valor al azar que Google nos devuelve tal cual: confirma que la respuesta es nuestra
    access_type: "offline", // pide el refreshToken para no tener que iniciar sesión cada hora
    prompt: "consent", // asegura que Google entregue el refreshToken aunque ya hubieras aceptado antes
  });
  return `${URL_AUTORIZACION}?${parametros}`;
}

// Lee la dirección a la que Google nos devolvió y saca el código.
export function leerRetorno(urlRetorno: string, estadoEsperado: string): string {
  const parametros = new URL(urlRetorno).searchParams;
  const error = parametros.get("error");
  if (error === "access_denied") throw new Error("Cancelaste el inicio de sesión o no diste permiso.");
  if (error) throw new Error(`Google respondió con un error: ${error}`);
  if (parametros.get("state") !== estadoEsperado) {
    throw new Error("La respuesta de Google no corresponde a esta solicitud (state distinto).");
  }
  const codigo = parametros.get("code");
  if (!codigo) throw new Error("Google no devolvió ningún código.");
  return codigo;
}

// Llama al servidor de tokens de Google y convierte su respuesta en una Sesion.
async function pedirTokens(
  cuerpo: Record<string, string>,
  pedir: Pedir,
  ahora: number,
  refreshAnterior?: string,
): Promise<Sesion> {
  const respuesta = await pedir(URL_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(cuerpo).toString(),
  });
  const datos = await respuesta.json();
  if (!respuesta.ok) {
    throw new Error(`Google rechazó la solicitud de tokens: ${datos.error_description ?? datos.error}`);
  }
  // Al renovar, Google no siempre manda un refreshToken nuevo: entonces seguimos con el anterior.
  const refreshToken = datos.refresh_token ?? refreshAnterior;
  if (!refreshToken) throw new Error("Google no entregó un refreshToken.");
  return {
    accessToken: datos.access_token,
    refreshToken,
    expiraEn: ahora + datos.expires_in * 1000,
  };
}

export function canjearCodigo(
  config: ConfigGoogle,
  codigo: string,
  verificador: string,
  redirectUri: string,
  pedir: Pedir = fetch,
  ahora = Date.now(),
): Promise<Sesion> {
  return pedirTokens(
    {
      grant_type: "authorization_code",
      code: codigo,
      code_verifier: verificador,
      redirect_uri: redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    },
    pedir,
    ahora,
  );
}

export function renovarSesion(
  config: ConfigGoogle,
  refreshToken: string,
  pedir: Pedir = fetch,
  ahora = Date.now(),
): Promise<Sesion> {
  return pedirTokens(
    {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    },
    pedir,
    ahora,
    refreshToken,
  );
}

// ¿Sirve todavía el accessToken? Dejamos un margen de un minuto para no usarlo justo al caducar.
export function sesionVigente(sesion: Sesion, ahora = Date.now()): boolean {
  return sesion.expiraEn - 60_000 > ahora;
}
