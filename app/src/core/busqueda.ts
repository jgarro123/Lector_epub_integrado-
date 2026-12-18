import { collapse, compare } from "foliate-js/epubcfi.js";
import type { CapituloLibro } from "./mapa";

export interface Coincidencia {
  cfi: string;
  excerpt: { pre: string; match: string; post: string };
}

export interface GrupoBusqueda {
  id: number;
  titulo: string;
  resultados: (Coincidencia & { adelante: boolean })[];
}

// El índice puede agrupar varias secciones XHTML bajo un título. Dos capítulos
// que se llaman igual siguen siendo distintos por su posición en el índice.
export function grupoDeSeccion(capitulos: readonly CapituloLibro[], seccion: number,
  desde: number, etiqueta: string) {
  let i = capitulos.length - 1;
  while (i >= 0 && capitulos[i].fraccion > desde) i--;
  if (i >= 0) return { id: i, titulo: capitulos[i].etiqueta };
  return { id: -seccion - 1, titulo: etiqueta || "Sección " + (seccion + 1) };
}

// La fracción sitúa la sección. Dentro de ella comparamos el comienzo del
// resultado con el final de la página visible, incluso en la frontera exacta.
export function masAdelante(desde: number, hasta: number, actual: number, cfi: string, pagina?: string) {
  if (desde > actual) return true;
  if (hasta < actual) return false;
  return !pagina || compare(collapse(cfi), collapse(pagina, true)) >= 0;
}

// Foliate comparte el resaltado entre consultas de una misma vista. Si una
// sección aún se está descomprimiendo, descartamos su respuesta y cerramos el
// generador antes de dejar que la siguiente consulta pinte la misma vista.
export class TurnoBusqueda {
  private turno = 0;
  private anterior = Promise.resolve();

  cancelar() {
    this.turno++;
  }

  ejecutar<T>(generar: () => AsyncIterable<T>, recibir: (lote: T) => void,
    terminar: () => void, fallo: (error: unknown) => void) {
    const turno = ++this.turno;
    this.anterior = this.anterior.then(async () => {
      if (turno !== this.turno) return;
      try {
        for await (const lote of generar()) {
          if (turno !== this.turno) return;
          recibir(lote);
        }
        if (turno === this.turno) terminar();
      } catch (error) {
        if (turno === this.turno) fallo(error);
      }
    });
    return this.anterior;
  }
}
