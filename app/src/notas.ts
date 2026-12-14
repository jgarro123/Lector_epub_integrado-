// Servicio de notas: une el núcleo (core/notas.ts, core/paleta.ts) con el almacén local.
// La pantalla solo llama a estas funciones; las reglas (versión, creadoEn inmutable,
// borrado lógico, paleta estable) viven en el núcleo y están probadas allí.
import { borrarNota, crearSubrayado, editarNota, notasDelLibro, type Ancla, type CambiosNota, type EstiloMarca, type Nota } from "./core/notas";
import { PALETA_INICIAL, usarColor } from "./core/paleta";
import { cargarNota, cargarPaleta, guardarNota, guardarPaleta, listarNotasDeLibro } from "./almacen";

/** Las notas vivas de un libro, en el orden en que aparecen. */
export async function notasDe(libroId: string): Promise<Nota[]> {
  return notasDelLibro(await listarNotasDeLibro(libroId), libroId);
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

/** Borra una nota (borrado lógico: queda marcada para que el borrado se sincronice). */
export async function quitarNota(id: string, ahora = new Date()): Promise<void> {
  const nota = await cargarNota(id);
  if (nota && !nota.borrado) await guardarNota(borrarNota(nota, ahora));
}

async function recordarColor(libroId: string, color: string, ahora: Date) {
  const colores = usarColor(await paletaDe(libroId), color);
  await guardarPaleta({ libroId, colores, actualizadoEn: ahora.toISOString() });
}
