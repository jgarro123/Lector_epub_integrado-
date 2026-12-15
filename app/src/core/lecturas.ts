// Días de lectura: cómo se acumula lo que lees cada día, a partir de los pasos de página.
import type { DiaDeLectura } from "./modelo";

// Si entre dos pasos de página pasan más de 5 minutos, se cuenta como pausa y no como lectura.
export const PAUSA_MAXIMA_MS = 5 * 60_000;

/** Fecha local del dispositivo en formato AAAA-MM-DD (el día "de calendario" en que lees). */
export function diaLocal(momento: Date): string {
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${momento.getFullYear()}-${dos(momento.getMonth() + 1)}-${dos(momento.getDate())}`;
}

/**
 * Suma un paso de página al día de lectura correspondiente.
 * `previo` es lo que ya había guardado para ese libro, ese día y ese dispositivo (si había).
 */
export function acumularLectura(
  previo: DiaDeLectura | undefined,
  evento: { libroId: string; fraccion: number; momento: Date; dispositivoId: string },
): DiaDeLectura {
  const fraccion = Math.min(1, Math.max(0, evento.fraccion));
  if (!previo) {
    return {
      libroId: evento.libroId,
      dia: diaLocal(evento.momento),
      dispositivoId: evento.dispositivoId,
      desdeFraccion: fraccion,
      hastaFraccion: fraccion,
      minutos: 0,
      actualizadoEn: evento.momento.toISOString(),
    };
  }
  const desdeAnterior = evento.momento.getTime() - new Date(previo.actualizadoEn).getTime();
  const sumar = desdeAnterior > 0 && desdeAnterior <= PAUSA_MAXIMA_MS ? desdeAnterior / 60_000 : 0;
  // Una posición válida sustituye el tramo desconocido sin perder sus minutos.
  const { tramoDesconocido, ...anterior } = previo;
  return {
    ...anterior,
    desdeFraccion: !tramoDesconocido && Number.isFinite(previo.desdeFraccion) ? Math.min(previo.desdeFraccion, fraccion) : fraccion,
    hastaFraccion: !tramoDesconocido && Number.isFinite(previo.hastaFraccion) ? Math.max(previo.hastaFraccion, fraccion) : fraccion,
    minutos: Math.round((previo.minutos + sumar) * 10) / 10, // una décima de minuto basta
    actualizadoEn: evento.momento.toISOString(),
  };
}
