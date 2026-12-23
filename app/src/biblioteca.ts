// Servicio de la biblioteca: añadir, listar y quitar libros, registrar la lectura
// y traer a la biblioteca el libro que se leía en la v0.1.
//
// Leer los metadatos de un EPUB (título, autor, portada) necesita el motor foliate, que solo
// funciona en el navegador; por eso esa función se recibe como parámetro (`leerMetadatos`)
// y las pruebas pueden usar una falsa.
import { calcularLibroId } from "./core/huella";
import { acumularLectura, diaLocal } from "./core/lecturas";
import { colorDesdeId } from "./core/color";
import { diaDeTermino, ordenarBiblioteca, resumirExperiencia, type Experiencia, type LibroConProgreso } from "./core/biblioteca";
import { SCHEMA_VERSION, type DatosEpub, type Libro, type Metadatos } from "./core/modelo";
import type { Nota } from "./core/notas";
import {
  actualizarLibro,
  borrarDatosV01,
  borrarLibro,
  cambiarLibro,
  cargarDiaDeLectura,
  cargarArchivo,
  cargarIntentos,
  cargarLibro,
  cargarLibroAbierto,
  cargarLibroV01,
  cargarMarcaTerminado,
  cargarPosicionV01,
  cargarProgreso,
  guardarDiaDeLectura,
  guardarIntentos,
  guardarLibro,
  guardarLibroAbierto,
  guardarProgreso,
  listarLecturas,
  listarLibros,
  listarNotasDeLibro,
  listarProgresos,
  olvidarLibroAbierto,
} from "./almacen";
import { guardarDescarga } from "./almacen-sync";

export type LeerMetadatos = (archivo: Blob) => Promise<Metadatos>;

/** Añade un EPUB a la biblioteca. Si ese mismo archivo ya estaba (misma huella), no lo duplica. */
export async function anadirLibro(
  archivo: File,
  leerMetadatos: LeerMetadatos,
  ahora = new Date(),
): Promise<{ libro: Libro; yaExistia: boolean }> {
  const libroId = await calcularLibroId(archivo);
  const existente = await cargarLibro(libroId);
  if (existente) {
    // Permite aportar el archivo a mano cuando la ficha ya vino de Drive y no hay red.
    if (!await cargarArchivo(libroId)) {
      const { portada } = await leerMetadatos(archivo);
      await guardarDescarga(libroId, archivo, portada);
    }
    return { libro: existente, yaExistia: true };
  }

  const meta = await leerMetadatos(archivo);
  const libro: Libro = {
    libroId,
    // Si el libro no trae título, usamos el nombre del archivo sin la extensión.
    titulo: meta.titulo || archivo.name.replace(/\.epub$/i, ""),
    autor: meta.autor,
    idioma: meta.idioma,
    portada: meta.portada,
    color: meta.color ?? colorDesdeId(libroId),
    nombreArchivo: archivo.name,
    tamano: archivo.size,
    anadidoEn: ahora.toISOString(),
    schemaVersion: SCHEMA_VERSION,
    ...(meta.datos && { datos: meta.datos }),
    // Si ya estuvo aquí y lo habías terminado, lo sigue estando.
    ...(await cargarMarcaTerminado(libroId)),
  };
  await guardarLibro(libro, archivo);
  return { libro, yaExistia: false };
}

/** Todos los libros con su progreso, el último leído primero. */
export async function cargarBiblioteca(): Promise<LibroConProgreso[]> {
  const [libros, progresos, lecturas] = await Promise.all([listarLibros(), listarProgresos(), listarLecturas()]);
  return ordenarBiblioteca(libros, progresos, new Set(lecturas.map((l) => l.libroId)));
}

/** La ficha de un libro con lo que se sabe de su lectura. Undefined si ya no está en este dispositivo. */
export async function cargarFicha(
  libroId: string, conTinta: (nota: Nota) => boolean, ahora = new Date(),
): Promise<{ libro: Libro; experiencia: Experiencia } | undefined> {
  const [libro, progreso, lecturas, notas] = await Promise.all([
    cargarLibro(libroId), cargarProgreso(libroId), listarLecturas(), listarNotasDeLibro(libroId),
  ]);
  return libro && { libro, experiencia: resumirExperiencia({ libro, progreso, lecturas, notas }, ahora, conTinta) };
}

/** «Terminado» lo dice la persona: llegar al final hojeando no cuenta. La marca viaja con la ficha. */
export async function marcarTerminado(libroId: string, terminado: boolean, ahora = new Date()): Promise<void> {
  const lecturas = (await listarLecturas()).filter((l) => l.libroId === libroId);
  const momento = ahora.toISOString();
  await cambiarLibro(libroId, (libro) => ({
    ...libro,
    terminadoEn: terminado ? diaDeTermino(lecturas, ahora) : null,
    marcaEn: momento,
    actualizadoEn: momento, // con esto la 0.9.2 también se queda con esta ficha
  }));
}

/** Quita un libro de este dispositivo (ficha, archivo y progreso). Nunca sus notas. */
export async function quitarLibro(libroId: string): Promise<void> {
  await borrarLibro(libroId);
  if ((await cargarLibroAbierto()) === libroId) await olvidarLibroAbierto();
}

/**
 * Guarda dónde va la lectura y suma el paso de página al día de lectura de hoy.
 * Se llama cada vez que pasas de página.
 */
export async function registrarLectura(
  libroId: string,
  ubicacion: { cfi: string; fraccion?: number; capitulo?: string },
  dispositivoId: string,
  ahora = new Date(),
): Promise<void> {
  if (ubicacion.fraccion !== undefined && !Number.isFinite(ubicacion.fraccion)) return;
  await guardarPosicion(libroId, ubicacion, dispositivoId, ahora);
  // Sin fracción (por ejemplo, una posición migrada de la v0.1) no sabemos qué tramo se leyó.
  if (ubicacion.fraccion === undefined) return;
  const previo = await cargarDiaDeLectura(libroId, diaLocal(ahora), dispositivoId);
  await guardarDiaDeLectura(
    acumularLectura(previo, { libroId, fraccion: ubicacion.fraccion, momento: ahora, dispositivoId }),
  );
}

/**
 * Guarda solo la posición, sin sumar un día de lectura. Sirve para recuperar el avance
 * al volver de un salto: regresar a la página de antes no es leerla otra vez.
 */
export async function guardarPosicion(
  libroId: string,
  ubicacion: { cfi: string; fraccion?: number; capitulo?: string },
  dispositivoId: string,
  ahora = new Date(),
): Promise<void> {
  await guardarProgreso({
    libroId,
    cfi: ubicacion.cfi,
    porcentaje: Math.max(0, Math.min(100, Math.round((ubicacion.fraccion ?? 0) * 100))),
    capitulo: ubicacion.capitulo,
    leidoEn: ahora.toISOString(),
    dispositivoId,
  });
}

/**
 * Da color a los libros que no lo tienen (los añadidos con la v0.2.0): el de su portada o,
 * si no hay portada, uno derivado de su huella. `calcular` saca el color de una imagen.
 */
export async function completarColores(calcular: (portada: Blob) => Promise<string | undefined>): Promise<void> {
  for (const libro of await listarLibros()) {
    if (libro.color) continue;
    const color = (libro.portada && (await calcular(libro.portada))) || colorDesdeId(libro.libroId);
    await actualizarLibro({ ...libro, color });
  }
}

export type LeerDatos = (archivo: Blob) => Promise<DatosEpub>;

const MAXIMO_INTENTOS = 3;

/** Lee del EPUB los datos de la ficha, si le faltan y el archivo está aquí. Devuelve si la completó. */
export async function completarFicha(libroId: string, leer: LeerDatos): Promise<boolean> {
  const archivo = await cargarArchivo(libroId);
  if (!archivo || (await cargarLibro(libroId))?.datos) return false;
  const datos = await leer(archivo);
  const ficha = await cambiarLibro(libroId, (libro) => (libro.datos ? undefined : { ...libro, datos }));
  return !!ficha;
}

/**
 * Completa las fichas de los libros añadidos antes de la 0.10, uno a uno. Recorrer un EPUB entero
 * cuesta, así que `seguir` se consulta antes de cada libro: al abrir uno para leer, se deja para luego.
 * El intento se apunta antes de empezar: un EPUB que cierre la app no la cerrará en cada arranque.
 */
export async function completarFichas(leer: LeerDatos, seguir: () => boolean): Promise<void> {
  for (const { libroId, titulo, datos } of await listarLibros()) {
    if (datos) continue;
    if (!seguir()) return;
    const intentos = await cargarIntentos();
    if ((intentos[libroId] ?? 0) >= MAXIMO_INTENTOS || !(await cargarArchivo(libroId))) continue;
    await guardarIntentos({ ...intentos, [libroId]: (intentos[libroId] ?? 0) + 1 });
    try {
      await completarFicha(libroId, leer);
      const { [libroId]: _hecho, ...resto } = await cargarIntentos();
      await guardarIntentos(resto);
    } catch (error) {
      console.warn(`No se pudieron leer los datos de «${titulo}»`, error);
    }
  }
}

/**
 * Migración desde la v0.1: allí había un único libro guardado por su nombre de archivo.
 * Lo añade a la biblioteca con su posición, lo deja como libro abierto y borra lo viejo.
 * Devuelve true si había algo que migrar. Si se interrumpe, se puede repetir sin duplicar.
 */
export async function migrarDesdeV01(
  leerMetadatos: LeerMetadatos,
  dispositivoId: string,
  ahora = new Date(),
): Promise<boolean> {
  const viejo = await cargarLibroV01();
  if (!viejo) return false;

  const archivo = new File([viejo.archivo], viejo.nombre, { type: "application/epub+zip" });
  const { libro } = await anadirLibro(archivo, leerMetadatos, ahora);
  const cfi = await cargarPosicionV01(viejo.nombre);
  if (cfi && !(await cargarProgreso(libro.libroId))) {
    // El porcentaje se desconoce hasta volver a abrirlo; se corrige en la primera página.
    await registrarLectura(libro.libroId, { cfi }, dispositivoId, ahora);
  }
  await guardarLibroAbierto(libro.libroId);
  await borrarDatosV01(viejo.nombre);
  return true;
}
