// «En la tablet ibas en el capítulo 9»: si otro dispositivo leyó más adelante, se ofrece ir
// allí. La página nunca se mueve sola bajo los ojos de quien ya está leyendo.
import type { Copia } from "./core/archivos-sync";
import type { Progreso } from "./core/modelo";

export interface AvanceDeOtro {
  progreso: Progreso;
  texto: string;
  clave: string; // identifica este avance: descartarlo no silencia los siguientes
}

const DONDE: Record<string, string> = { "Tablet Android": "la tablet", "Teléfono Android": "el teléfono", PC: "el PC" };

/** Cómo llamar a cada equipo dentro de una frase: «la tablet», «el PC». */
export function nombresDeEquipos(copias: readonly Copia[]) {
  const nombres = new Map<string, string>();
  for (const { archivo } of copias) {
    if (archivo.tipo !== "dispositivos") continue;
    for (const { dispositivoId, nombre } of archivo.registros) {
      nombres.set(dispositivoId, DONDE[nombre] ?? "«" + nombre + "»");
    }
  }
  return nombres;
}

/** Se busca en las copias de Drive y no en el progreso combinado, que ya pudo quedar por detrás
 * de lo que se acaba de leer aquí. */
export function avanceDeOtro(copias: readonly Copia[], libroId: string, dispositivoId: string, aqui: number): AvanceDeOtro | null {
  const nombres = nombresDeEquipos(copias);
  const avances = new Map<string, Progreso>();
  for (const { archivo } of copias) {
    if (archivo.tipo === "progreso") {
      for (const p of archivo.registros) {
        if (p.libroId !== libroId || p.dispositivoId === dispositivoId) continue;
        const previo = avances.get(p.dispositivoId);
        if (!previo || p.leidoEn > previo.leidoEn) avances.set(p.dispositivoId, p);
      }
    }
  }
  // De cada dispositivo cuenta lo último que leyó, y entre ellos el más reciente.
  const [progreso] = [...avances.values()].sort((a, b) => b.leidoEn.localeCompare(a.leidoEn));
  if (!progreso || progreso.porcentaje <= Math.round(aqui * 100)) return null;
  const lugar = nombres.get(progreso.dispositivoId) ?? "otro dispositivo";
  return {
    progreso,
    texto: `En ${lugar} ibas ${progreso.capitulo ? "en «" + progreso.capitulo + "»" : "más adelante"}`,
    clave: [libroId, progreso.dispositivoId, progreso.leidoEn].join("|"),
  };
}
