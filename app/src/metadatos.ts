// Lee de dentro de un EPUB su título, autor, idioma y portada, sin mostrarlo en pantalla.
// Usa el mismo motor que el lector (foliate-js). La portada se reduce a una miniatura
// para que la biblioteca cargue rápido y no ocupe espacio de más.
import { makeBook } from "foliate-js/view.js";
import { nombresDeAutores, textoEpub } from "./core/biblioteca";
import { colorDominante } from "./core/color";
import type { DatosEpub, Metadatos } from "./core/modelo";
import { datosDelEpub } from "./datos-epub";

const ANCHO_MINIATURA = 320; // píxeles; de sobra para una tarjeta de biblioteca

// Abre el EPUB, saca de él lo que haga falta y lo cierra siempre.
async function conLibro<T>(archivo: Blob, sacar: (libro: any) => Promise<T>): Promise<T> {
  // foliate mira el nombre del archivo para saber qué formato es: le damos uno si no lo trae.
  const conNombre = archivo instanceof File ? archivo : new File([archivo], "libro.epub");
  const libro = await makeBook(conNombre);
  try {
    return await sacar(libro);
  } finally {
    libro.destroy?.();
  }
}

/** Lo justo para la tarjeta de la biblioteca. */
export const leerMetadatos = (archivo: Blob): Promise<Metadatos> => conLibro(archivo, metadatosDe);

/** Los datos de la ficha. Para estimar las páginas recorre todo el texto del libro. */
export const leerDatos = (archivo: Blob): Promise<DatosEpub> => conLibro(archivo, datosDelEpub);

/** Todo a la vez, al añadir un libro. Si los datos fallan, el libro se añade igual y se reintentan luego. */
export const leerMetadatosYDatos = (archivo: Blob): Promise<Metadatos> =>
  conLibro(archivo, async (libro) => ({ ...(await metadatosDe(libro)), datos: await datosDelEpub(libro).catch(() => undefined) }));

async function metadatosDe(libro: any): Promise<Metadatos> {
  const m = libro.metadata ?? {};
  const idioma = Array.isArray(m.language) ? m.language[0] : m.language;
  const portada: Blob | null = await libro.getCover?.().catch(() => null);
  return {
    titulo: textoEpub(m.title),
    autor: nombresDeAutores(m.author),
    idioma: idioma || undefined,
    portada: portada ? await miniatura(portada) : undefined,
    color: portada ? await colorDePortada(portada) : undefined,
  };
}

// Reduce una imagen a ANCHO_MINIATURA de ancho, conservando la proporción.
// Si algo falla (formato raro), devuelve la imagen original: mejor grande que sin portada.
async function miniatura(imagen: Blob): Promise<Blob> {
  try {
    const mapa = await createImageBitmap(imagen);
    const escala = Math.min(1, ANCHO_MINIATURA / mapa.width);
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(mapa.width * escala);
    lienzo.height = Math.round(mapa.height * escala);
    lienzo.getContext("2d")!.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
    mapa.close();
    const reducida = await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/jpeg", 0.85));
    return reducida ?? imagen;
  } catch {
    return imagen;
  }
}

/** Color dominante de una portada: se reduce a 32×32 píxeles y se buscan los tonos más repetidos. */
export async function colorDePortada(imagen: Blob): Promise<string | undefined> {
  try {
    const mapa = await createImageBitmap(imagen);
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 32;
    const contexto = lienzo.getContext("2d")!;
    contexto.drawImage(mapa, 0, 0, 32, 32);
    mapa.close();
    return colorDominante(contexto.getImageData(0, 0, 32, 32).data);
  } catch {
    return undefined;
  }
}
