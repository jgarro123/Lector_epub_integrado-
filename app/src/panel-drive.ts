// La primera sincronización se pide explícitamente. En las versiones anteriores
// conectar Google solo daba permiso para escribir un archivo de prueba.
import { estadoSello } from "./core/navegacion";
import { isTauri } from "@tauri-apps/api/core";
import { ConexionGoogle } from "./conexion";
import { Drive } from "./drive";
import { cargarArchivo, obtenerDispositivoId } from "./almacen";
import { detectarPlataforma } from "./actualizaciones";
import { retornoTauri, retornoVentana } from "./retorno-oauth";
import { alGuardarCambio } from "./cola-sync";
import { cuentaActiva, descargasPendientes, estadoSync, hayPendientes, elegirVersion } from "./almacen-sync";
import { abrirDesdeDrive, sincronizarDrive } from "./sincronizar-drive";
import { hayEscritasPorSubir, sincronizarEscritas } from "./sincronizar-escritas";
import { ColaDescargas, type EstadoDescarga } from "./cola-descargas";
import type { Libro } from "./core/modelo";
import { leerMetadatos } from "./metadatos";
import { jsonEstable, type ConflictoNota } from "./core/sincronizacion";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const NOMBRES_TIPO: Record<string, string> = {
  subrayado: "Subrayado", nota_margen: "Al margen", nota_capitulo: "Nota de capítulo",
  marcador: "Marcador", nota_libro: "Cuaderno",
};
const nombreEstilo = (estilo?: string) =>
  estilo === "linea" ? "Línea" : estilo === "ondulado" ? "Ondulado" : "Fondo";

export function montarPanelDrive(
  alRecibir: () => Promise<void>, editando: () => boolean, terminarGuardado: () => Promise<void>,
  alDescargar: (id: string, estado: EstadoDescarga | "local") => void,
  alRecibirEscritas: () => Promise<void>,
) {
  const sello = $("sello-drive");
  const panel = $("panel-drive");
  const estado = $("drive-estado");
  const detalle = $("drive-detalle");
  const btnSync = $<HTMLButtonElement>("btn-sincronizar");
  const btnConectar = $<HTMLButtonElement>("btn-conectar");
  const btnDesconectar = $<HTMLButtonElement>("btn-desconectar");

  // La credencial viene de app/.env.local, que no está en el repositorio.
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const clientSecret = import.meta.env.VITE_GOOGLE_CLIENT_SECRET;
  const conexion =
    clientId && clientSecret
      ? new ConexionGoogle({ clientId, clientSecret }, isTauri() ? retornoTauri : retornoVentana)
      : null;
  const drive = conexion ? new Drive(conexion.token) : null;
  // Los relatos de las notas dicen dónde leías: un teléfono no es «la tablet».
  const nombreDispositivo = detectarPlataforma() !== "android" ? "PC" :
    Math.min(screen.width, screen.height) < 600 ? "Teléfono Android" : "Tablet Android";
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
  let avisosEscritas: string[] = [];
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
    const textos = [...avisosSync, ...avisosEscritas, ...descargas.avisos()];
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
      btnConectar.hidden = btnDesconectar.hidden = true;
      return;
    }
    const conectada = await conexion.conectada();
    const activa = conectada && !!await cuentaActiva();
    btnConectar.hidden = conectada;
    btnSync.hidden = btnDesconectar.hidden = !conectada;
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
      : (conectada ? "Al activar la sincronización" : "Al conectar") +
        " se guardarán tus EPUB, notas y avances en esa cuenta de Drive.";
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
    const botones = [btnConectar, btnDesconectar, btnSync];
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

  // Conectar ya es querer sincronizar: un solo paso. Si la primera sincronización falla, la
  // sesión queda hecha y el botón «Activar sincronización» permite repetir solo esa parte.
  btnConectar.addEventListener("click", async () => {
    let conectada = false;
    await ocupado("Esperando a que inicies sesión en Google…", async () => {
      await conexion!.conectar();
      aviso = "";
      conectada = true;
    });
    if (conectada) await sincronizar(true);
  });

  // Dos toques, como «Quitar» en la biblioteca: desconectar obliga a iniciar sesión otra vez.
  let armado: ReturnType<typeof setTimeout> | undefined;
  function desarmar() {
    clearTimeout(armado);
    armado = undefined;
    btnDesconectar.textContent = "Desconectar";
  }
  btnDesconectar.addEventListener("click", () => {
    if (!armado) {
      btnDesconectar.textContent = "¿Desconectar? Tus libros y notas siguen aquí";
      armado = setTimeout(desarmar, 5000);
      return;
    }
    desarmar();
    void ocupado("Desconectando…", async () => {
      descargas.desconectar();
      await conexion!.desconectar();
      clearTimeout(espera);
      aviso = ultima = "";
    });
  });

  sello.addEventListener("click", () => {
    panel.hidden = false;
    if (!ocupada) void pintar();
  });
  // Como las hojas del lector: se cierra con ✕, tocando fuera, con Esc o con Atrás.
  function cerrar() {
    if (panel.hidden) return false;
    panel.hidden = true;
    desarmar();
    sello.focus({ preventScroll: true });
    return true;
  }
  $("btn-cerrar-drive").addEventListener("click", cerrar);
  panel.addEventListener("click", ev => { if (ev.target === panel) cerrar(); });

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
        const textos = soloAspecto && distintos.length ? distintos.map(campo => {
          if (campo === "etiquetas") return nota.etiquetas.join(", ") || "Sin etiquetas";
          if (campo === "color") return nota.color ? "" : "Sin color";
          return nombreEstilo(nota.estilo);
        }) : [nota.borrado ? "Eliminada" : NOMBRES_TIPO[nota.tipo] ?? nota.tipo, nota.ancla?.cita, nota.contenido,
          nota.color && nombreEstilo(nota.estilo), ...nota.etiquetas, new Date(nota.actualizadoEn).toLocaleString("es")];
        descripcion.textContent = textos.filter(Boolean).join(" · ");
        // El color se ve; su código no le dice nada a nadie.
        if (nota.color && (!soloAspecto || distintos.includes("color"))) {
          const muestra = document.createElement("span");
          muestra.className = "muestra-color";
          muestra.dataset.color = nota.color;
          muestra.style.setProperty("--color", nota.color);
          muestra.setAttribute("role", "img");
          muestra.setAttribute("aria-label", "Color " + nota.color);
          descripcion.prepend(muestra);
        }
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
      const enTurno = <T>(accion: () => Promise<T>): Promise<T> =>
        navigator.locks ? navigator.locks.request("mi-lector-drive", accion) as Promise<T> : accion();
      const ciclo = await enTurno(() => sincronizarDrive(drive, equipo, manual));
      ultima = ciclo.escritoEn;
      if (ciclo.descargas || ciclo.conflictos.length) await alRecibir();
      // También en ciclos sin JSON nuevos: pueden quedar libros de un intento anterior.
      descargas.actualizar(await descargasPendientes());
      // Las notas ya están a salvo y a la vista. Las hojas a mano pesan más y van después.
      const escritas = await enTurno(async () =>
        sincronizarEscritas(drive, ciclo.inventario, await obtenerDispositivoId()));
      avisosEscritas = escritas.avisos;
      if (escritas.cambio) await alRecibirEscritas();
      aviso = ciclo.conflictos.length ? "Hay ediciones distintas de una nota. Revisa las versiones." :
        ciclo.avisos.length || avisosEscritas.length ? "Sincronización con avisos." : "Sincronización completada.";
      return aviso;
    });
  }

  const hayPorEnviar = async () => !!await hayPendientes() || hayEscritasPorSubir();

  btnSync.onclick = () => void sincronizar(true);
  async function alSalir() {
    if (!drive || !await cuentaActiva()) return;
    await terminarGuardado();
    if (await hayPorEnviar()) await sincronizar(false, true);
  }
  return {
    alSalir,
    cerrar,
    /** Se copió algo de Las notas: enviarlo sin esperar al próximo ciclo. */
    async alCambiarEscritas() {
      if (drive && await cuentaActiva() && await hayEscritasPorSubir()) programar();
    },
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
        if (!document.hidden && await cuentaActiva() && await hayPorEnviar()) volver();
      }, 3 * 60_000);
      volver();
    },
    descargar: (libro: Libro) => descargas.abrir(libro),
    quitarDescarga: (id: string) => descargas.quitar(id),
    estadoDescarga: (id: string) => descargas.estado(id),
  };
}
