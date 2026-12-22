// Cómo se abre la página de Google y cómo nos enteramos de que la persona volvió.
//
// - En la app (Tauri, PC y Android): abrimos un puerto local con Rust, mandamos a la persona al
//   navegador del sistema y esperamos a que Google la devuelva a http://127.0.0.1:<puerto>.
// - En un navegador normal (desarrollo y pruebas automáticas): abrimos Google en una ventana
//   emergente que, al volver a nuestra propia página, nos pasa la dirección y se cierra.
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { ObtenerRetorno } from "./conexion";

export const retornoTauri: ObtenerRetorno = async (urlPara) => {
  const puerto = await invoke<number>("oauth_abrir_puerto");
  const redirectUri = `http://127.0.0.1:${puerto}`;
  await openUrl(urlPara(redirectUri));
  const ruta = await invoke<string>("oauth_esperar_retorno");
  return { redirectUri, urlRetorno: redirectUri + ruta };
};

const TIPO_MENSAJE = "milector-oauth-retorno";

export const retornoVentana: ObtenerRetorno = (urlPara) =>
  new Promise((resolver, rechazar) => {
    const redirectUri = `${location.origin}/`;
    const ventana = window.open(urlPara(redirectUri), "milector-google", "width=500,height=650");
    if (!ventana) return rechazar(new Error("El navegador bloqueó la ventana de Google."));

    const alRecibir = (ev: MessageEvent) => {
      // Solo aceptamos mensajes de nuestra propia página.
      if (ev.origin !== location.origin || ev.data?.tipo !== TIPO_MENSAJE) return;
      terminar();
      resolver({ redirectUri, urlRetorno: ev.data.url });
    };
    // Si la persona cierra la ventana sin terminar, dejamos de esperar. La ventana también se
    // cierra sola al responder, y con el equipo ocupado su mensaje llega un poco después:
    // por eso se le da un segundo antes de darla por abandonada.
    let gracia: ReturnType<typeof setTimeout> | undefined;
    const vigilancia = setInterval(() => {
      if (!ventana.closed) return;
      clearInterval(vigilancia);
      gracia = setTimeout(() => {
        terminar();
        rechazar(new Error("Se cerró la ventana de Google antes de terminar."));
      }, 1000);
    }, 500);
    const terminar = () => {
      clearInterval(vigilancia);
      clearTimeout(gracia);
      window.removeEventListener("message", alRecibir);
    };
    window.addEventListener("message", alRecibir);
  });

// Se llama al arrancar la página. Si esta es la ventana emergente que volvió de Google,
// pasa la dirección a la ventana principal, se cierra y devuelve true (la app no debe arrancar).
export function reenviarSiEsRetorno(): boolean {
  const parametros = new URLSearchParams(location.search);
  const vieneDeGoogle = parametros.has("state") && (parametros.has("code") || parametros.has("error"));
  if (!window.opener || !vieneDeGoogle) return false;
  window.opener.postMessage({ tipo: TIPO_MENSAJE, url: location.href }, location.origin);
  window.close();
  return true;
}
