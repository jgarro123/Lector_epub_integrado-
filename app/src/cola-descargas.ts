// Una sola cola para la descarga automática y para quien toca una portada.
// Solo la petición explícita de apertura espera al EPUB. La sincronización de
// notas puede seguir funcionando aunque haya muchos libros por descargar.
import type { Libro } from "./core/modelo";

export type EstadoDescarga = "pendiente" | "descargando" | "error";
export class HuellaIncorrecta extends Error {}

interface Tarea {
  libro: Libro;
  estado: EstadoDescarga;
  aviso?: string;
  huellaIncorrecta?: boolean;
  esperas: { resolver: (epub: Blob) => void; rechazar: (e: unknown) => void }[];
}

export class ColaDescargas {
  private tareas = new Map<string, Tarea>();
  private actual?: { tarea: Tarea; control: AbortController };
  private pausada = false;
  private sinEspacio = "";

  constructor(
    private descargar: (libro: Libro, signal: AbortSignal) => Promise<Blob>,
    private cambio: (libroId: string, estado: EstadoDescarga | "local") => void,
  ) {}

  estado(id: string) {
    return this.tareas.get(id)?.estado;
  }

  avisos() {
    const avisos = this.sinEspacio ? [this.sinEspacio] : [];
    for (const t of this.tareas.values()) if (t.aviso) avisos.push(t.aviso);
    return avisos;
  }

  // Una sincronización confirmada abre un único turno de reintento. Una
  // huella incorrecta espera otro id de Drive o un toque explícito.
  actualizar(libros: readonly Libro[]) {
    const porId = new Map(libros.map(l => [l.libroId, l]));
    for (const [id, t] of this.tareas) {
      // La escritura local puede haberse confirmado justo antes del inventario.
      // Si lo quitaron, guardarDescarga también comprueba la ficha en su transacción.
      if (!porId.has(id) && t === this.actual?.tarea) continue;
      if (porId.get(id)?.driveFileId !== t.libro.driveFileId) this.quitar(id);
    }
    for (const libro of libros) {
      const t = this.tareas.get(libro.libroId);
      if (!t || (t.estado === "error" && !t.huellaIncorrecta && !this.sinEspacio)) this.encolar(libro);
    }
    this.continuar();
  }

  abrir(libro: Libro): Promise<Blob> {
    if (this.sinEspacio) return Promise.reject(new Error(this.sinEspacio));
    const t = this.tareas.get(libro.libroId);
    const tarea = t && t.estado !== "error" ? t : this.encolar(libro);
    const espera = new Promise<Blob>((resolver, rechazar) => tarea.esperas.push({ resolver, rechazar }));
    this.continuar();
    return espera;
  }

  pausar(pausa: boolean) {
    this.pausada = pausa;
    if (pausa) this.actual?.control.abort();
    else this.continuar();
  }

  quitar(id: string) {
    const tarea = this.tareas.get(id);
    if (!tarea) return;
    this.tareas.delete(id);
    if (this.actual?.tarea === tarea) this.actual.control.abort();
    for (const e of tarea.esperas) e.rechazar(new Error("La descarga se canceló."));
    this.cambio(id, "pendiente");
  }

  desconectar() {
    for (const id of this.tareas.keys()) this.quitar(id);
  }

  private encolar(libro: Libro) {
    const tarea: Tarea = { libro, estado: "pendiente", esperas: [] };
    this.tareas.set(libro.libroId, tarea);
    this.cambio(libro.libroId, tarea.estado);
    return tarea;
  }

  private continuar() {
    if (this.pausada || this.sinEspacio || this.actual) return;
    // Adelantar el libro solicitado sin interrumpir la transferencia en curso.
    let siguiente: Tarea | undefined;
    for (const tarea of this.tareas.values()) {
      if (tarea.estado !== "pendiente") continue;
      siguiente ??= tarea;
      if (tarea.esperas.length) {
        siguiente = tarea;
        break;
      }
    }
    if (siguiente) void this.procesar(siguiente);
  }

  private async procesar(t: Tarea) {
    const id = t.libro.libroId;
    const control = new AbortController();
    this.actual = { tarea: t, control };
    t.estado = "descargando";
    this.cambio(id, t.estado);
    try {
      const epub = await this.descargar(t.libro, control.signal);
      if (this.tareas.get(id) !== t) return;
      this.tareas.delete(id);
      for (const e of t.esperas) e.resolver(epub);
      this.cambio(id, "local");
    } catch (error) {
      if (this.tareas.get(id) !== t) return;
      if (control.signal.aborted) {
        // Al volver a la app se retoma la misma petición, incluso si se tocó la portada.
        t.estado = "pendiente";
      } else {
        t.estado = "error";
        if (error instanceof Error && error.name === "QuotaExceededError") {
          this.sinEspacio = `No hay espacio para descargar «${t.libro.titulo}».`;
          for (const otra of this.tareas.values()) {
            for (const e of otra.esperas.splice(0)) e.rechazar(new Error(this.sinEspacio));
          }
        } else {
          t.huellaIncorrecta = error instanceof HuellaIncorrecta;
          t.aviso = t.huellaIncorrecta
            ? `La huella de «${t.libro.titulo}» no coincide. Revisa el archivo de Drive.`
            : `No se pudo descargar «${t.libro.titulo}». Se reintentará al sincronizar.`;
          for (const e of t.esperas.splice(0)) e.rechazar(error);
        }
      }
      this.cambio(id, t.estado);
    } finally {
      this.actual = undefined;
      this.continuar();
    }
  }
}
