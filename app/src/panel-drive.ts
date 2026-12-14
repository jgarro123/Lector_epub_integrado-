// Panel "Drive" de la interfaz: conectar con Google, probar la lectura/escritura y desconectar.
// Es la pantalla de prueba de la Fase 0; más adelante la sincronización será automática.
import { isTauri } from "@tauri-apps/api/core";
import { ConexionGoogle } from "./conexion";
import { Drive } from "./drive";
import { probarDrive } from "./fase0";
import { obtenerDispositivoId } from "./almacen";
import { detectarPlataforma } from "./actualizaciones";
import { retornoTauri, retornoVentana } from "./retorno-oauth";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function montarPanelDrive() {
  const panel = $("panel-drive");
  const estado = $("drive-estado");
  const resultado = $("drive-resultado");
  const btnConectar = $<HTMLButtonElement>("btn-conectar");
  const btnProbar = $<HTMLButtonElement>("btn-probar");
  const btnDesconectar = $<HTMLButtonElement>("btn-desconectar");

  // La credencial viene de app/.env.local, que no está en el repositorio.
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const clientSecret = import.meta.env.VITE_GOOGLE_CLIENT_SECRET;
  const conexion =
    clientId && clientSecret
      ? new ConexionGoogle({ clientId, clientSecret }, isTauri() ? retornoTauri : retornoVentana)
      : null;
  const drive = conexion ? new Drive(conexion.token) : null;
  const nombreDispositivo = detectarPlataforma() === "android" ? "Tablet Android" : "PC";

  // Muestra los botones que tienen sentido según si hay sesión o no.
  async function pintar(mensaje?: string) {
    if (!conexion) {
      estado.textContent = "Falta la credencial de Google (archivo app/.env.local).";
      btnConectar.hidden = btnProbar.hidden = btnDesconectar.hidden = true;
      return;
    }
    const conectada = await conexion.conectada();
    btnConectar.hidden = conectada;
    btnProbar.hidden = btnDesconectar.hidden = !conectada;
    estado.textContent = mensaje ?? (conectada ? "Conectado a Google Drive." : "No conectado.");
  }

  // Ejecuta una acción mostrando "trabajando…" y convirtiendo los errores en un mensaje visible.
  async function ocupado(texto: string, accion: () => Promise<string | void>) {
    const botones = [btnConectar, btnProbar, btnDesconectar];
    botones.forEach((b) => (b.disabled = true));
    estado.textContent = texto;
    try {
      await pintar((await accion()) ?? undefined);
    } catch (error) {
      console.error(error);
      await pintar(error instanceof Error ? error.message : String(error));
    } finally {
      botones.forEach((b) => (b.disabled = false));
    }
  }

  btnConectar.addEventListener("click", () =>
    ocupado("Esperando a que inicies sesión en Google…", async () => {
      await conexion!.conectar();
    }),
  );

  btnProbar.addEventListener("click", () =>
    ocupado("Escribiendo y leyendo en tu Drive…", async () => {
      const id = await obtenerDispositivoId();
      const registros = await probarDrive(drive!, id, nombreDispositivo);
      resultado.replaceChildren(
        ...registros.map((r) => {
          const li = document.createElement("li");
          const este = r.dispositivoId === id ? " (este dispositivo)" : "";
          const cuando = new Date(r.escritoEn).toLocaleString("es");
          li.textContent = `${r.dispositivo}${este}: escribió el ${cuando} · ${r.veces} ${r.veces === 1 ? "vez" : "veces"}`;
          return li;
        }),
      );
      return "Prueba completada: Drive leído y escrito.";
    }),
  );

  btnDesconectar.addEventListener("click", () =>
    ocupado("Desconectando…", async () => {
      await conexion!.desconectar();
      resultado.replaceChildren();
    }),
  );

  $("btn-drive").addEventListener("click", () => {
    panel.hidden = false;
    pintar();
  });
  $("btn-cerrar-drive").addEventListener("click", () => (panel.hidden = true));
}
