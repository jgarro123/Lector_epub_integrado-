// Une las piezas del inicio de sesión: google.ts (el protocolo), almacen.ts (dónde se guarda la
// sesión) y una función que sabe abrir el navegador y esperar a que Google nos devuelva.
// Esa última cambia según dónde corre la app (Tauri o navegador), por eso se recibe de fuera.
import {
  aleatorio,
  calcularReto,
  canjearCodigo,
  leerRetorno,
  renovarSesion,
  sesionVigente,
  urlAutorizacion,
  type ConfigGoogle,
  type Pedir,
} from "./google";
import { borrarSesion, cargarSesion, guardarSesion } from "./almacen";

// Recibe "cómo construir la URL de Google para una dirección de retorno dada", abre el navegador
// y devuelve la dirección de retorno usada y la URL completa a la que Google volvió.
export type ObtenerRetorno = (
  urlPara: (redirectUri: string) => string,
) => Promise<{ redirectUri: string; urlRetorno: string }>;

export class ConexionGoogle {
  constructor(
    private config: ConfigGoogle,
    private obtenerRetorno: ObtenerRetorno,
    private pedir: Pedir = (entrada, opciones) => fetch(entrada, opciones), // ver nota en drive.ts
    private reloj: () => number = Date.now,
  ) {}

  async conectada(): Promise<boolean> {
    return (await cargarSesion()) !== undefined;
  }

  // Todo el baile de OAuth: verificador + reto, navegador, código y canje por tokens.
  async conectar(): Promise<void> {
    const verificador = aleatorio(48);
    const reto = await calcularReto(verificador);
    const estado = aleatorio(16);
    const { redirectUri, urlRetorno } = await this.obtenerRetorno((uri) =>
      urlAutorizacion(this.config, uri, reto, estado),
    );
    const codigo = leerRetorno(urlRetorno, estado);
    const sesion = await canjearCodigo(this.config, codigo, verificador, redirectUri, this.pedir, this.reloj());
    await guardarSesion(sesion);
  }

  // Devuelve un accessToken válido, renovándolo si caducó. Es lo que usa Drive en cada llamada.
  private enCurso?: Promise<string>;
  token = (): Promise<string> => {
    // Una descarga por lotes pide varias llaves a la vez. Renovamos solo una.
    return this.enCurso ??= this.obtenerToken().finally(() => { this.enCurso = undefined; });
  };

  private async obtenerToken(): Promise<string> {
    const sesion = await cargarSesion();
    if (!sesion) throw new Error("No hay sesión de Google: conecta primero.");
    if (sesionVigente(sesion, this.reloj())) return sesion.accessToken;
    const nueva = await renovarSesion(this.config, sesion.refreshToken, this.pedir, this.reloj());
    await guardarSesion(nueva);
    return nueva.accessToken;
  }

  // Desconectar = pedir a Google que anule el permiso y borrar las llaves de este dispositivo.
  async desconectar(): Promise<void> {
    const sesion = await cargarSesion();
    if (sesion) {
      try {
        await this.pedir("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: sesion.refreshToken }).toString(),
        });
      } catch {
        // Sin internet no se puede anular en Google; aun así borramos las llaves locales.
      }
    }
    await borrarSesion();
  }
}
