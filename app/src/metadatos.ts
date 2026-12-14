// Lee de dentro de un EPUB su título, autor, idioma y portada, sin mostrarlo en pantalla.
// Usa el mismo motor que el lector (foliate-js). La portada se reduce a una miniatura
// para que la biblioteca cargue rápido y no ocupe espacio de más.
import { makeBook } from "foliate-js/view.js";
import { nombresDeAutores, textoEpub } from "./core/biblioteca";
import { colorDominante } from "./core/color";
import type { Metadatos } from "./core/modelo";

const ANCHO_MINIATURA = 320; // píxeles; de sobra para una tarjeta de biblioteca

export async function leerMetadatos(archivo: Blob): Promise<Metadatos> {
  // foliate mira el nombre del archivo para saber qué formato es: le damos uno si no lo trae.
  const conNombre = archivo instanceof File ? archivo : new File([archivo], "libro.epub");
  const libro = await makeBook(conNombre);
  try {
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
  } finally {
    libro.destroy?.();
  }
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
