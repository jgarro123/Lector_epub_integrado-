// La primera sincronización se pide explícitamente. En las versiones anteriores
// conectar Google solo daba permiso para escribir un archivo de prueba.
import { estadoSello } from "./core/navegacion";
import { isTauri } from "@tauri-apps/api/core";
import { ConexionGoogle } from "./conexion";
import { Drive } from "./drive";
import { probarDrive } from "./fase0";
import { cargarArchivo, obtenerDispositivoId } from "./almacen";
import { detectarPlataforma } from "./actualizaciones";
import { retornoTauri, retornoVentana } from "./retorno-oauth";
import { alGuardarCambio } from "./cola-sync";
import { cuentaActiva, descargasPendientes, estadoSync, hayPendientes, elegirVersion } from "./almacen-sync";
import { abrirDesdeDrive, sincronizarDrive } from "./sincronizar-drive";
import { ColaDescargas, type EstadoDescarga } from "./cola-descargas";
import type { Libro } from "./core/modelo";
import { leerMetadatos } from "./metadatos";
import { jsonEstable, type ConflictoNota } from "./core/sincronizacion";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function montarPanelDrive(
  alRecibir: () => Promise<void>, editando: () => boolean, terminarGuardado: () => Promise<void>,
  alDescargar: (id: string, estado: EstadoDescarga | "local") => void,
) {
  const sello = $("sello-drive");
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
  let salidaPendiente = false;
  let espera: ReturnType<typeof setTimeout>;
  let aviso = "";
  let ultima = "";
  let sincronizacionActiva = false;
  let conflictos = false;
  let fallo: "red" | "otro" | undefined;
  const bajando = new Set<string>();
  let avisosSync: string[] = [];
  let avisosVisibles: string[] = [];
  const descargas = new ColaDescargas(async (libro, signal) => {
    if (!drive) throw new Error("Conecta Google Drive para descargar este libro.");
    // Una segunda ventana puede haber guardado el libro mientras esperaba.
    // Este bloqueo es independiente del de las notas y no las hace esperar.
    const bajar = async () => {
      signal.throwIfAborted();
      const local = await cargarArchivo(libro.libroId);
      return local ?? abrirDesdeDrive(drive, libro, leerMetadatos, signal);
    };
    return navigator.locks ? navigator.locks.request("mi-lector-descargas", { signal }, bajar) : bajar();
  }, (id, estado) => {
    if (estado === "descargando") bajando.add(id);
    else bajando.delete(id);
    alDescargar(id, estado);
    if (estado === "error" || (estado === "pendiente" && avisosVisibles.length)) pintarAvisos();
    pintarSello();
  });
  descargas.pausar(document.hidden);

  function pintarSello() {
    const valor = estadoSello({
      activa: sincronizacionActiva,
      enCurso: ocupada || bajando.size > 0,
      sinConexion: !navigator.onLine || fallo === "red",
      revisar: fallo === "otro" || conflictos || avisosVisibles.length > 0,
    });
    if (sello.dataset.estado === valor) return;
    const texto = { "sin-conexion": "Sin conexión", "al-dia": "Al día", sincronizando: "Sincronizando", revisar: "Revisar" }[valor];
    sello.dataset.estado = valor;
    sello.textContent = texto;
    sello.setAttribute("aria-label", "Drive, " + texto.toLowerCase());
  }

  function pintarAvisos() {
    const avisos = $("drive-avisos");
    const textos = [...avisosSync, ...descargas.avisos()];
    // Evitar que el lector de pantalla anuncie los mismos avisos por cada portada.
    if (textos.length === avisosVisibles.length && textos.every((t, i) => t === avisosVisibles[i])) return;
    avisosVisibles = textos;
    avisos.replaceChildren(...textos.map(texto => {
      const li = document.createElement("li");
      li.textContent = texto;
      return li;
    }));
    avisos.hidden = !avisos.childElementCount;
  }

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
    avisosSync = previo?.avisos ?? [];
    pintarAvisos();
    detalle.textContent = activa
      ? (cuando ? "Última sincronización el " + new Date(cuando).toLocaleString("es") + ". " : "") +
        (pendientes ? `Cambios pendientes de envío (${pendientes}).` : "Sincronización automática activa.")
      : "Al activar la sincronización se guardarán tus EPUB, notas y avances en esta cuenta de Drive.";
    sincronizacionActiva = activa;
    conflictos = !!previo?.conflictos.length;
    mostrarConflictos(previo?.conflictos ?? []);
    pintarSello();
  }

  // Ejecuta una acción mostrando "trabajando…" y convirtiendo los errores en un mensaje visible.
  async function ocupado(texto: string, accion: () => Promise<string | void>) {
    if (ocupada) return;
    ocupada = true;
    fallo = undefined;
    pintarSello();
    const botones = [btnConectar, btnProbar, btnDesconectar, btnSync];
    botones.forEach((b) => (b.disabled = true));
    estado.textContent = texto;
    try {
      await pintar((await accion()) ?? undefined);
    } catch (error) {
      fallo = error instanceof TypeError ? "red" : "otro";
      aviso = error instanceof TypeError ? "Sin conexión. Tus cambios siguen guardados en este dispositivo." :
        error instanceof Error ? error.message : "No se pudo completar la operación.";
      await pintar(aviso);
    } finally {
      ocupada = false;
      pintarSello();
      botones.forEach((b) => (b.disabled = false));
      // Si se ocultó la app durante una subida, el temporizador normal ya no
      // podrá enviar el último avance. Comprobar la cola al terminar esa subida.
      if (salidaPendiente) {
        salidaPendiente = false;
        void alSalir();
      }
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
      descargas.desconectar();
      await conexion!.desconectar();
      clearTimeout(espera);
      aviso = ultima = "";
      resultado.replaceChildren();
    }),
  );

  sello.addEventListener("click", () => {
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
      const variantes = [conflicto.elegida, ...conflicto.alternativas];
      const bases = variantes.map(({ color, estilo, etiquetas, actualizadoEn, ...resto }) => jsonEstable(resto));
      const soloAspecto = bases.every(b => b === bases[0]);
      const distintos = (["color", "estilo", "etiquetas"] as const).filter(campo =>
        variantes.some(n => jsonEstable(n[campo]) !== jsonEstable(variantes[0][campo])));
      for (const nota of variantes) {
        const descripcion = document.createElement("p");
        descripcion.textContent = soloAspecto && distintos.length ? distintos.map(campo => {
          if (campo === "etiquetas") return nota.etiquetas.join(", ") || "Sin etiquetas";
          if (campo === "color") return nota.color || "Sin color";
          return nota.estilo === "linea" ? "Línea" : nota.estilo === "ondulado" ? "Ondulado" : "Fondo";
        }).join(" · ") : [nota.borrado ? "Eliminada" : nota.tipo, nota.ancla?.cita, nota.contenido,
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

  async function sincronizar(manual: boolean, salida = false) {
    if (!drive || (!manual && (!await cuentaActiva() || (document.hidden && !salida)))) return;
    if (ocupada && salida) {
      salidaPendiente = true;
      return;
    }
    if (ocupada || (editando() && !salida)) {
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
      aviso = ciclo.conflictos.length ? "Hay ediciones distintas de una nota. Revisa las versiones." :
        ciclo.avisos.length ? "Sincronización con avisos." : "Sincronización completada.";
      if (ciclo.descargas || ciclo.conflictos.length) await alRecibir();
      // También en ciclos sin JSON nuevos: pueden quedar libros de un intento anterior.
      descargas.actualizar(await descargasPendientes());
      return aviso;
    });
  }

  btnSync.onclick = () => void sincronizar(true);
  async function alSalir() {
    if (!drive || !await cuentaActiva()) return;
    await terminarGuardado();
    if (await hayPendientes()) await sincronizar(false, true);
  }
  return {
    alSalir,
    iniciar() {
      if (!drive) return;
      descargas.pausar(document.hidden);
      alGuardarCambio(programar);
      const volver = () => void sincronizar(false);
      window.addEventListener("offline", pintarSello);
      window.addEventListener("online", volver);
      document.addEventListener("visibilitychange", () => {
        descargas.pausar(document.hidden);
        if (document.hidden) void alSalir();
        else volver();
      });
      setInterval(async () => {
        if (!document.hidden && await cuentaActiva() && await hayPendientes()) volver();
      }, 3 * 60_000);
      volver();
    },
    descargar: (libro: Libro) => descargas.abrir(libro),
    quitarDescarga: (id: string) => descargas.quitar(id),
    estadoDescarga: (id: string) => descargas.estado(id),
  };
}
