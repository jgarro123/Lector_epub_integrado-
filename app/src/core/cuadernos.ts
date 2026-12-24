// Los cuadernos con enlaces al libro (docs/cuadernos-enlazados.md). Una nota sobre un pasaje puede
// vivir suelta, en el propio pasaje, o como entrada de un cuaderno que recuerda a qué pasaje lleva.
//
// El enlace se guarda en un solo lado, la entrada. Lo que hay al otro lado se busca: dos copias del
// mismo enlace podrían contradecirse al sincronizar.
import {
  borrarNota, crearEntradaCuaderno, editarNota, restaurarNota, type Ancla, type DatosNota, type Nota,
} from "./notas";

export type Destino = "suelta" | "capitulo" | "libro";
export type Cuaderno = Exclude<Destino, "suelta">;
/** El orden vale también para enseñarlos juntos: en la ventana de la nota y en la espina. */
export const DESTINOS: readonly Destino[] = ["suelta", "capitulo", "libro"];

/** El capítulo de un pasaje. Se reconoce por dónde empieza: dos pueden llamarse igual. */
export interface CapituloDePasaje { cfi: string; etiqueta: string }

export type EntradaEnlazada = Nota & { ancla: Ancla };

/** Una entrada de cuaderno que lleva a un pasaje. Las de antes, sin enlace, siguen como estaban. */
export function esEntradaEnlazada(n: Nota): n is EntradaEnlazada {
  return n.tipo === "nota_libro" && !!n.ancla && n.enlaces.length > 0;
}

/**
 * ¿Lleva a un lugar del libro y no a un pasaje? Es la nota a mano que se empieza desde el cuaderno.
 * Se enlaza a sí misma a propósito: las versiones ya instaladas solo respetan una entrada en blanco
 * si tiene algún enlace. Sin él, abrirla con «Editar» y cerrarla la borraría en todos los dispositivos.
 */
export function esDeLugar(n: Nota): n is EntradaEnlazada {
  return esEntradaEnlazada(n) && n.enlaces.every(id => id === n.id);
}

/** La nota del pasaje al que lleva una entrada, si sale de alguno. */
export const pasajeDe = (entrada: Nota) => entrada.enlaces.find(id => id !== entrada.id);

/** Lo que hace las veces de cita en una entrada sin pasaje: cuándo y dónde se empezó. */
export function nombreDeLugar(entrada: Nota): string {
  const fecha = new Date(entrada.creadoEn).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
  return fecha + (entrada.capitulo ? " · " + entrada.capitulo : "");
}

/** Se guarda antes de saber si se escribirá algo. Mientras no tenga nada, no se enseña. */
export function crearEntradaDeLugar(
  datos: DatosNota & { lugar: Pick<Ancla, "cfi" | "fraccion">; capitulo?: string; capituloCfi?: string },
): EntradaEnlazada {
  const { lugar, capitulo, capituloCfi, ...resto } = datos;
  const nueva = crearEntradaCuaderno(resto);
  return {
    ...nueva, enlaces: [nueva.id], ...(capitulo && { capitulo }), ...(capituloCfi && { capituloCfi }),
    ancla: { cfi: lugar.cfi, fraccion: lugar.fraccion, cita: "", prefijo: "", sufijo: "" },
  };
}

/** Los marcadores y las notas de Claude se quedan donde están. */
export function puedeIrACuaderno(n: Nota): boolean {
  return (n.tipo === "subrayado" || n.tipo === "nota_margen") && n.autor === "yo" && !!n.ancla;
}

export const cuadernoDeEntrada = (entrada: Nota): Cuaderno => entrada.capituloCfi ? "capitulo" : "libro";

function suyas(notas: Iterable<Nota>, pasajeId: string, cuaderno: Cuaderno): EntradaEnlazada[] {
  return Array.from(notas).filter(esEntradaEnlazada)
    .filter(n => n.enlaces.includes(pasajeId) && cuadernoDeEntrada(n) === cuaderno);
}

/**
 * La entrada de un pasaje en un cuaderno. Como mucho hay una, pero dos dispositivos sin conexión
 * pueden crear cada uno la suya. Entonces vale siempre la misma, y la otra sigue en el cuaderno.
 */
export function entradaDePasaje(notas: Iterable<Nota>, pasajeId: string, cuaderno: Cuaderno): EntradaEnlazada | undefined {
  return suyas(notas, pasajeId, cuaderno).filter(n => !n.borrado).sort((a, b) =>
    Number(!a.contenido) - Number(!b.contenido) || a.creadoEn.localeCompare(b.creadoEn) || a.id.localeCompare(b.id))[0];
}

/** Las entradas de un capítulo, en el orden del libro. */
export function entradasDeCapitulo(notas: Iterable<Nota>, capituloCfi: string): EntradaEnlazada[] {
  return Array.from(notas).filter(esEntradaEnlazada).filter(n => !n.borrado && n.capituloCfi === capituloCfi)
    .sort((a, b) => a.ancla.fraccion - b.ancla.fraccion || a.creadoEn.localeCompare(b.creadoEn));
}

export interface Lugar {
  pasaje: Nota;
  cuaderno: Cuaderno;
  capitulo?: CapituloDePasaje; // obligatorio en el cuaderno del capítulo
}

/**
 * La entrada lista para guardar: la que ya existe, la que se borró o una nueva. Recuperar la borrada
 * conserva su id, que es el que lleva escrito el enlace en la hoja de Las notas.
 */
export function prepararEntrada(notas: Iterable<Nota>, lugar: Lugar, contenido: string, datos: Omit<DatosNota, "libroId">): EntradaEnlazada {
  const { cuaderno, capitulo } = lugar;
  const todas = Array.from(notas);
  // La copia de la pantalla puede ir por detrás de lo guardado, o llevar la posición ajustada para el mapa.
  const pasaje = todas.find(n => n.id === lugar.pasaje.id) ?? lugar.pasaje;
  if (!pasaje.ancla) throw new Error("Esta nota no tiene un lugar en el libro.");
  if (cuaderno === "capitulo" && !capitulo) throw new Error("No se encontró el capítulo de este pasaje.");
  const viva = entradaDePasaje(todas, pasaje.id, cuaderno);
  if (viva) return !contenido || viva.contenido === contenido ? viva : { ...editarNota(viva, { contenido }, datos.ahora), ancla: viva.ancla };
  const ancla = structuredClone(pasaje.ancla);
  const borrada = suyas(todas, pasaje.id, cuaderno).sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn))[0];
  // Lo que tenía escrito al borrarse no vuelve: elegir otra vez el cuaderno es empezar de nuevo.
  if (borrada) return { ...restaurarNota(borrada, datos.ahora), contenido, ancla };
  const nueva = crearEntradaCuaderno({ ...datos, libroId: pasaje.libroId });
  return {
    ...nueva, contenido, ancla, enlaces: [pasaje.id],
    ...(cuaderno === "capitulo" && { capitulo: capitulo!.etiqueta, capituloCfi: capitulo!.cfi }),
  };
}

/**
 * Cambia de sitio el texto de una nota. Devuelve lo que hay que guardar, todo a la vez: así un fallo
 * a mitad de camino no lo pierde ni lo repite. Sin nada que mudar, la lista vuelve vacía.
 *
 * No se muda si donde está hay tinta (la hoja seguiría allí, separada de su texto) ni si el destino
 * ya tiene texto: mezclar dos notas no se podría deshacer.
 */
export function mudarTexto(
  notas: Iterable<Nota>, lugar: Omit<Lugar, "cuaderno"> & { de: Destino; a: Destino },
  conTinta: (nota: Nota) => boolean, datos: Omit<DatosNota, "libroId">,
): Nota[] {
  const todas = Array.from(notas);
  const pasaje = todas.find(n => n.id === lugar.pasaje.id);
  if (!pasaje || pasaje.borrado || lugar.de === lugar.a) return [];
  const en = (d: Destino) => d === "suelta" ? pasaje : entradaDePasaje(todas, pasaje.id, d);
  const origen = en(lugar.de);
  if (!origen?.contenido || conTinta(origen) || en(lugar.a)?.contenido) return [];
  const { contenido } = origen;
  return [
    lugar.a === "suelta" ? editarNota(pasaje, { contenido }, datos.ahora)
      : prepararEntrada(todas, { pasaje, cuaderno: lugar.a, capitulo: lugar.capitulo }, contenido, datos),
    // El subrayado se queda en el libro, sin texto. Una entrada vacía ya no tiene nada que decir.
    lugar.de === "suelta" ? editarNota(pasaje, { contenido: "" }, datos.ahora) : borrarNota(origen, datos.ahora),
  ];
}
