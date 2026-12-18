// @vitest-environment node
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { borrarLibro, cargarArchivo, operar } from "./almacen";
import { activarSync, descargasPendientes, guardarDescarga, hayPendientes } from "./almacen-sync";
import { ColaDescargas, HuellaIncorrecta } from "./cola-descargas";
import type { Libro } from "./core/modelo";
import { abrirDesdeDrive } from "./sincronizar-drive";
import { calcularLibroId } from "./core/huella";

const libro = (id: string): Libro => ({
  libroId: id, driveFileId: "drive-" + id, titulo: id, autor: "Autora", tamano: 5,
  nombreArchivo: id + ".epub", anadidoEn: "2026-12-18T12:00:00Z", schemaVersion: 1,
});
const [a, b, c] = ["A", "B", "C"].map(libro);
const epub = new Blob(["libro"]);

function diferida() {
  let soltar!: (blob: Blob) => void;
  const promesa = new Promise<Blob>(resolver => { soltar = resolver; });
  return { promesa, soltar };
}

beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); });
afterEach(() => vi.unstubAllGlobals());

describe("Descarga automática de la biblioteca", () => {
  it("calcula pendientes con las fichas vivas, el catálogo local y las bajas del equipo", async () => {
    await operar<void>(["libros", "datos"], "readwrite", tx => {
      for (const l of [a, b, c, { ...libro("D"), borrado: true }, { ...libro("E"), driveFileId: undefined }]) {
        tx.objectStore("libros").put(l);
      }
      tx.objectStore("datos").put("C", "quitado:C");
    });
    await guardarDescarga("A", epub);
    expect(await descargasPendientes()).toEqual([b]);
    await guardarDescarga("B", epub);
    expect(await descargasPendientes()).toEqual([]);
    expect(await hayPendientes()).toBe(0);
  });

  it("da prioridad al toque sin duplicar ni solapar la descarga en curso", async () => {
    const inicio = diferida();
    const bajar = vi.fn(async (l: Libro) => l === a ? inicio.promesa : epub);
    const cambios = vi.fn();
    const cola = new ColaDescargas(bajar, cambios);
    cola.actualizar([a, b, c]);
    const abrirC = cola.abrir(c);
    const abrirA = cola.abrir(a);
    cola.actualizar([a, b, c]);
    expect(bajar).toHaveBeenCalledTimes(1);
    expect(cola.estado("A")).toBe("descargando");
    expect(cola.estado("C")).toBe("pendiente");
    inicio.soltar(epub);
    await expect(abrirA).resolves.toBe(epub);
    await expect(abrirC).resolves.toBe(epub);
    expect(bajar.mock.calls.map(([l]) => l.libroId)).toEqual(["A", "C", "B"]);
    expect(cambios).toHaveBeenCalledWith("C", "local");
    expect(cola.estado("C")).toBeUndefined();
  });

  it("continúa con los demás y reintenta el fallo de red una vez en el siguiente ciclo", async () => {
    const bajar = vi.fn(async () => epub).mockRejectedValueOnce(new TypeError("sin red"));
    const cola = new ColaDescargas(bajar, vi.fn());
    cola.actualizar([a, b]);
    await cola.abrir(b);
    expect(bajar).toHaveBeenCalledTimes(2);
    expect(cola.estado("A")).toBe("error");
    expect(cola.avisos().join()).toContain("Se reintentará");
    cola.actualizar([a]);
    await cola.abrir(a);
    expect(bajar).toHaveBeenCalledTimes(3);
    expect(cola.avisos()).toEqual([]);
  });

  it("avisa de una huella inválida sin insistir en la misma copia", async () => {
    const bajar = vi.fn(async () => epub).mockRejectedValueOnce(new HuellaIncorrecta());
    const cola = new ColaDescargas(bajar, vi.fn());
    await expect(cola.abrir(a)).rejects.toBeInstanceOf(HuellaIncorrecta);
    cola.actualizar([a]);
    cola.actualizar([a]);
    expect(bajar).toHaveBeenCalledTimes(1);
    expect(cola.avisos().join()).toContain("huella");
    cola.actualizar([{ ...a, driveFileId: "reemplazo" }]);
    expect(bajar).toHaveBeenCalledTimes(2);
    expect(cola.avisos()).toEqual([]);
  });

  it("detiene toda la cola hasta otro arranque si se agota el espacio", async () => {
    const bajar = vi.fn(async () => epub).mockRejectedValueOnce(new DOMException("Lleno", "QuotaExceededError"));
    const cola = new ColaDescargas(bajar, vi.fn());
    cola.actualizar([a, b]);
    await expect(cola.abrir(b)).rejects.toThrow("No hay espacio para descargar «A»");
    expect(cola.avisos()).toEqual(["No hay espacio para descargar «A»."]);
    cola.pausar(true);
    cola.pausar(false);
    cola.actualizar([a, b, c]);
    await expect(cola.abrir(c)).rejects.toThrow(/espacio/);
    expect(bajar).toHaveBeenCalledTimes(1);
    const nueva = new ColaDescargas(bajar, vi.fn());
    await expect(nueva.abrir(a)).resolves.toBe(epub);
  });

  it("suspende la transferencia al ocultar la app y conserva la apertura solicitada al volver", async () => {
    const bajar = vi.fn(async (_l: Libro, _signal: AbortSignal) => epub)
      .mockImplementationOnce((_l, signal) => new Promise<Blob>((_, rechazar) => {
        signal.addEventListener("abort", () => rechazar(signal.reason));
      }));
    const cola = new ColaDescargas(bajar, vi.fn());
    cola.pausar(true);
    cola.actualizar([a, b]);
    const abierto = cola.abrir(b);
    expect(bajar).not.toHaveBeenCalled();
    cola.pausar(false);
    cola.pausar(true);
    expect(bajar.mock.calls[0][1].aborted).toBe(true);
    await vi.waitFor(() => expect(cola.estado("B")).toBe("pendiente"));
    expect(bajar).toHaveBeenCalledTimes(1);
    cola.pausar(false);
    await expect(abierto).resolves.toBe(epub);
    expect(bajar.mock.calls.map(([l]) => l.libroId)).toEqual(["B", "B", "A"]);
    expect(cola.avisos()).toEqual([]);
  });

  it("olvida los quitados y cancela las aperturas al desconectar", async () => {
    const espera = diferida();
    const bajar = vi.fn((_l: Libro, _signal: AbortSignal) => espera.promesa);
    const cola = new ColaDescargas(bajar, vi.fn());
    cola.actualizar([a, b, c]);
    const abrirB = cola.abrir(b);
    cola.quitar("B");
    await expect(abrirB).rejects.toThrow(/canceló/);
    const abrirA = cola.abrir(a);
    cola.desconectar();
    await expect(abrirA).rejects.toThrow(/canceló/);
    expect(bajar.mock.calls[0][1].aborted).toBe(true);
    espera.soltar(epub);
    expect(cola.estado("C")).toBeUndefined();
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("no guarda una transferencia interrumpida ni recupera un libro quitado durante la descarga", async () => {
    const l = libro(await calcularLibroId(epub));
    await activarSync("cuenta", "equipo");
    await operar<void>(["libros"], "readwrite", tx => { tx.objectStore("libros").put(l); });
    const control = new AbortController();
    const drive = { cuenta: async () => "cuenta", descargarEpub: async (_id: string, signal?: AbortSignal) => {
      if (signal) control.abort();
      return epub;
    } };
    const meta = async () => ({ titulo: "Título", autor: "Autora" });
    await expect(abrirDesdeDrive(drive, l, meta, control.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(await cargarArchivo(l.libroId)).toBeUndefined();
    await expect(abrirDesdeDrive(drive, l, async () => {
      await borrarLibro(l.libroId);
      return meta();
    })).rejects.toThrow(/se quitó/);
    expect(await cargarArchivo(l.libroId)).toBeUndefined();
    expect(await hayPendientes()).toBe(0);
  });
});
