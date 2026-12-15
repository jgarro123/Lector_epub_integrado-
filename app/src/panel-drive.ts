// La primera sincronización se pide explícitamente. En las versiones anteriores
// conectar Google solo daba permiso para escribir un archivo de prueba.
import { isTauri } from "@tauri-apps/api/core";
import { ConexionGoogle } from "./conexion";
import { Drive } from "./drive";
import { probarDrive } from "./fase0";
import { obtenerDispositivoId } from "./almacen";
import { detectarPlataforma } from "./actualizaciones";
import { retornoTauri, retornoVentana } from "./retorno-oauth";
import { alGuardarCambio } from "./cola-sync";
import { cuentaActiva, estadoSync, hayPendientes, elegirVersion } from "./almacen-sync";
import { abrirDesdeDrive, sincronizarDrive } from "./sincronizar-drive";
import type { Libro } from "./core/modelo";
import type { LeerMetadatos } from "./biblioteca";
import type { ConflictoNota } from "./core/sincronizacion";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function montarPanelDrive(alRecibir: () => Promise<void>, editando: () => boolean) {
  const panel = $("panel-drive");
  const estado = $("drive-estado");
  const resultado = $("drive-resultado");
  const detalle = $("drive-detalle");
  const btnSync = $<HTMLButtonElement>("btn-sincronizar");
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
  const equipo = { nombre: nombreDispositivo, plataforma: detectarPlataforma() };
  let ocupada = false;
  let espera: ReturnType<typeof setTimeout>;
  let aviso = "";
  let ultima = "";

  // Muestra los botones que tienen sentido según si hay sesión o no.
  async function pintar(mensaje?: string) {
    if (!conexion) {
      estado.textContent = "Falta la credencial de Google (archivo app/.env.local).";
      btnConectar.hidden = btnProbar.hidden = btnDesconectar.hidden = true;
      return;
    }
    const conectada = await conexion.conectada();
    const activa = conectada && !!await cuentaActiva();
    btnConectar.hidden = conectada;
    btnSync.hidden = btnDesconectar.hidden = !conectada;
    btnProbar.hidden = !conectada || activa;
    btnSync.textContent = activa ? "Sincronizar ahora" : "Activar sincronización";
    estado.textContent = mensaje ?? (conectada ? aviso || "Conectado a Google Drive." : "No conectado.");
    const previo = activa ? await estadoSync() : undefined;
    const cuando = ultima || previo?.ultima;
    const pendientes = activa ? await hayPendientes() : 0;
    detalle.textContent = activa
      ? (cuando ? "Última sincronización el " + new Date(cuando).toLocaleString("es") + ". " : "") +
        (pendientes ? `Cambios pendientes de envío (${pendientes}).` : "Sincronización automática activa.")
      : "Al activar la sincronización se guardarán tus EPUB, notas y avances en esta cuenta de Drive.";
    mostrarConflictos(previo?.conflictos ?? []);
  }

  // Ejecuta una acción mostrando "trabajando…" y convirtiendo los errores en un mensaje visible.
  async function ocupado(texto: string, accion: () => Promise<string | void>) {
    if (ocupada) return;
    ocupada = true;
    const botones = [btnConectar, btnProbar, btnDesconectar, btnSync];
    botones.forEach((b) => (b.disabled = true));
    estado.textContent = texto;
    try {
      await pintar((await accion()) ?? undefined);
    } catch (error) {
      aviso = error instanceof TypeError ? "Sin conexión. Tus cambios siguen guardados en este dispositivo." :
        error instanceof Error ? error.message : "No se pudo completar la operación.";
      await pintar(aviso);
    } finally {
      ocupada = false;
      botones.forEach((b) => (b.disabled = false));
    }
  }

  btnConectar.addEventListener("click", () =>
    ocupado("Esperando a que inicies sesión en Google…", async () => {
      await conexion!.conectar();
      aviso = "";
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
      clearTimeout(espera);
      aviso = ultima = "";
      resultado.replaceChildren();
    }),
  );

  $("btn-drive").addEventListener("click", () => {
    panel.hidden = false;
    if (!ocupada) void pintar();
  });
  $("btn-cerrar-drive").addEventListener("click", () => (panel.hidden = true));

  function mostrarConflictos(conflictos: ConflictoNota[]) {
    // Los textos de los dispositivos se muestran siempre como texto, incluso si contienen HTML.
    const contenedor = $("drive-conflictos");
    contenedor.replaceChildren();
    for (const conflicto of conflictos) {
      const grupo = document.createElement("details");
      const resumen = document.createElement("summary");
      resumen.textContent = "Ediciones de una nota · Elegir versión";
      grupo.append(resumen);
      for (const nota of [conflicto.elegida, ...conflicto.alternativas]) {
        const descripcion = document.createElement("p");
        descripcion.textContent = [nota.borrado ? "Eliminada" : nota.tipo, nota.ancla?.cita, nota.contenido,
          nota.color, nota.estilo, ...nota.etiquetas, new Date(nota.actualizadoEn).toLocaleString("es")].filter(Boolean).join(" · ");
        const boton = document.createElement("button");
        boton.textContent = nota.borrado ? "Confirmar borrado" : "Conservar esta versión";
        boton.onclick = () => void ocupado("Guardando la versión…", async () => {
          await elegirVersion(nota);
          await alRecibir();
          return "Versión guardada en este dispositivo.";
        });
        grupo.append(descripcion, boton);
      }
      contenedor.append(grupo);
    }
  }

  function programar() {
    clearTimeout(espera);
    espera = setTimeout(() => void sincronizar(false), 4000);
  }

  async function sincronizar(manual: boolean) {
    if (!drive || (!manual && (!await cuentaActiva() || document.hidden))) return;
    if (ocupada || editando()) {
      programar();
      return;
    }
    clearTimeout(espera);
    await ocupado("Sincronizando…", async () => {
      // Dos ventanas de la misma instalación comparten el archivo de escritura.
      const ejecutar = () => sincronizarDrive(drive, equipo, manual);
      const ciclo = navigator.locks ? await navigator.locks.request("mi-lector-drive", ejecutar) : await ejecutar();
      ultima = ciclo.escritoEn;
      resultado.replaceChildren();
      aviso = ciclo.conflictos.length ? "Hay ediciones distintas de una nota. Revisa las versiones." : "Sincronización completada.";
      if (ciclo.descargas || ciclo.conflictos.length) await alRecibir();
      return aviso;
    });
  }

  btnSync.onclick = () => void sincronizar(true);
  return {
    iniciar() {
      if (!drive) return;
      alGuardarCambio(programar);
      const volver = () => void sincronizar(false);
      window.addEventListener("online", volver);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) volver(); });
      setInterval(async () => {
        if (!document.hidden && await cuentaActiva() && await hayPendientes()) volver();
      }, 3 * 60_000);
      volver();
    },
    async descargar(libro: Libro, leer: LeerMetadatos) {
      if (!drive) throw new Error("Conecta Google Drive para descargar este libro.");
      return abrirDesdeDrive(drive, libro, leer);
    },
  };
}
