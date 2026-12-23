// Servicio de notas: une el núcleo (core/notas.ts, core/paleta.ts) con el almacén local.
// La pantalla solo llama a estas funciones; las reglas (versión, creadoEn inmutable,
// borrado lógico, paleta estable) viven en el núcleo y están probadas allí.
import {
  borrarNota, crearEntradaCuaderno, crearMarcador, crearNotaCapitulo, crearNotaMargen, crearSubrayado,
  cuadernoDelLibro, editarNota, notasDelLibro, restaurarNota, type Ancla, type CambiosNota, type EstiloMarca, type Nota,
} from "./core/notas";
import { mudarTexto, prepararEntrada, type Destino, type Lugar } from "./core/cuadernos";
import { PALETA_INICIAL, usarColor } from "./core/paleta";
import { cambiarNotasDeLibro, cargarNota, cargarPaleta, guardarSiFalta, guardarNota, guardarPaleta, listarNotasDeLibro } from "./almacen";

/** Las notas vivas de un libro, en el orden en que aparecen. */
export async function notasDe(libroId: string): Promise<Nota[]> {
  return notasDelLibro(await listarNotasDeLibro(libroId), libroId);
}

export async function anotarMargen(libroId: string, ancla: Ancla, dispositivoId: string): Promise<Nota> {
  const nota = crearNotaMargen({ libroId, ancla, dispositivoId });
  await guardarNota(nota);
  return nota;
}

/** Solo al empezar a escribir. Para abrir la hoja basta con consultar las notas existentes. */
export function anotarCapitulo(libroId: string, ancla: Ancla, capitulo: string, dispositivoId: string): Promise<Nota> {
  return guardarSiFalta(crearNotaCapitulo({ libroId, ancla, capitulo, dispositivoId }));
}

export function marcarPagina(libroId: string, ancla: Ancla, capitulo: string, dispositivoId: string): Promise<Nota> {
  return guardarSiFalta(crearMarcador({ libroId, ancla, capitulo, dispositivoId }));
}

export async function cuadernoDe(libroId: string): Promise<Nota[]> {
  return cuadernoDelLibro(await listarNotasDeLibro(libroId), libroId);
}

export async function nuevaEntrada(libroId: string, dispositivoId: string): Promise<Nota> {
  const nota = crearEntradaCuaderno({ libroId, dispositivoId });
  await guardarNota(nota);
  return nota;
}

/** La entrada de un pasaje en un cuaderno, con ese texto. Si ya existe, es la misma. */
export async function anotarEnCuaderno(lugar: Lugar, contenido: string, dispositivoId: string, ahora = new Date()): Promise<Nota> {
  let entrada: Nota | undefined;
  await cambiarNotasDeLibro(lugar.pasaje.libroId, notas => {
    const antes = new Set(notas);
    entrada = prepararEntrada(notas, lugar, contenido, { dispositivoId, ahora });
    return antes.has(entrada) ? [] : [entrada]; // sin cambios no hay nada que guardar ni que enviar
  });
  return entrada!;
}

/** Pasa el texto de una nota a otro sitio. Devuelve las notas que cambiaron. */
export function mudarNota(lugar: Omit<Lugar, "cuaderno"> & { de: Destino; a: Destino }, conTinta: (nota: Nota) => boolean,
  dispositivoId: string, ahora = new Date()): Promise<Nota[]> {
  return cambiarNotasDeLibro(lugar.pasaje.libroId, notas => mudarTexto(notas, lugar, conTinta, { dispositivoId, ahora }));
}

/** Los 5 colores a mano de un libro (los de partida si aún no se ha subrayado nada). */
export async function paletaDe(libroId: string): Promise<string[]> {
  return (await cargarPaleta(libroId))?.colores ?? PALETA_INICIAL;
}

/** Subraya un fragmento. Si el color es nuevo, entra en la paleta del libro. */
export async function subrayar(
  libroId: string,
  ancla: Ancla,
  color: string,
  estilo: EstiloMarca,
  dispositivoId: string,
  ahora = new Date(),
): Promise<Nota> {
  const nota = crearSubrayado({ libroId, dispositivoId, ancla, color, estilo, ahora });
  await guardarNota(nota);
  await recordarColor(libroId, color, ahora);
  return nota;
}

/** Cambia el texto, el color o el estilo de una nota. Devuelve la nota actualizada. */
export async function cambiarNota(id: string, cambios: CambiosNota, ahora = new Date()): Promise<Nota> {
  const nota = await cargarNota(id);
  if (!nota || nota.borrado) throw new Error("Esa nota ya no existe.");
  const editada = editarNota(nota, cambios, ahora);
  await guardarNota(editada);
  if (cambios.color) await recordarColor(nota.libroId, cambios.color, ahora);
  return editada;
}

/**
 * Borra una nota (borrado lógico: queda marcada para que el borrado se sincronice).
 * Devuelve la nota borrada para poder ofrecer «Deshacer», o nada si ya lo estaba.
 */
export async function quitarNota(id: string, ahora = new Date()): Promise<Nota | undefined> {
  const nota = await cargarNota(id);
  if (!nota || nota.borrado) return;
  const borrada = borrarNota(nota, ahora);
  await guardarNota(borrada);
  return borrada;
}

/**
 * Recupera una nota borrada, con su texto, su color y su fecha de creación. Parte de lo que hay
 * guardado ahora, no de una copia: entre el borrado y «Deshacer» pudo pasar una sincronización.
 */
export async function recuperarNota(id: string, ahora = new Date()): Promise<Nota> {
  const nota = await cargarNota(id);
  if (!nota) throw new Error("Esa nota ya no existe.");
  if (!nota.borrado) return nota;
  const recuperada = restaurarNota(nota, ahora);
  await guardarNota(recuperada);
  return recuperada;
}

async function recordarColor(libroId: string, color: string, ahora: Date) {
  const colores = usarColor(await paletaDe(libroId), color);
  await guardarPaleta({ libroId, colores, actualizadoEn: ahora.toISOString() });
}
