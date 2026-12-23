// Modelo de datos de MI lector: la forma de lo que se guarda en el dispositivo y en el Drive.
// Esto es parte del "núcleo" (core): no usa pantalla ni Tauri, para que en la Fase 5 lo pueda
// usar también el servidor MCP de Claude. El esquema completo está en el draw.io (pestaña 6).

// Versión del formato de los datos. Sube cuando cambie la forma de algo guardado,
// para que dispositivos con versiones distintas de la app se entiendan (especificación §6).
export const SCHEMA_VERSION = 1;

/** Un libro de la biblioteca. Su identidad es la huella del archivo, no el nombre. */
export interface Libro {
  libroId: string; // huella SHA-256 del EPUB en hexadecimal (64 caracteres)
  titulo: string;
  autor: string; // "" si el libro no lo indica
  idioma?: string;
  portada?: Blob; // miniatura de la portada, si el libro trae una
  color?: string; // color del libro en hex: el dominante de la portada o, sin portada, uno derivado del libroId
  nombreArchivo: string; // nombre con el que se añadió (solo informativo)
  driveFileId?: string; // permite abrir el EPUB a demanda en un equipo nuevo
  tamano: number; // bytes del EPUB
  anadidoEn: string; // fecha ISO
  schemaVersion: number;
  // Desde la 0.10, para la ficha del libro (tarea 008). Son opcionales y no suben schemaVersion:
  // la 0.9.2 los acepta y los conserva sin conocerlos.
  actualizadoEn?: string; // fecha ISO del último cambio hecho a mano en la ficha
  datos?: DatosEpub;
  // Día (AAAA-MM-DD) en que se terminó, confirmado por la persona. Quitar la marca escribe null en
  // vez de borrar el campo: al combinar copias, un campo que falta se completaría con el viejo.
  terminadoEn?: string | null;
  marcaEn?: string; // fecha ISO en que se puso o se quitó esa marca: manda la más reciente
}

/** Lo que el EPUB dice de sí mismo. Todo puede faltar: hay libros muy mal etiquetados. */
export interface DatosEpub {
  autores?: string[]; // uno por uno, para poder filtrar por cada uno
  editorial?: string;
  publicado?: string; // el año, «1967»
  sinopsis?: string; // sin HTML, un párrafo por línea
  temas?: string[];
  isbn?: string;
  identificador?: string; // el que traiga el libro si no hay ISBN
  capitulos?: number;
  paginas?: { cuantas: number; reales: boolean }; // reales: las numeró la edición impresa
}

/** Dónde va la lectura de un libro. Gana la más reciente (§5), nunca "la más avanzada" (§3.3). */
export interface Progreso {
  libroId: string;
  cfi: string; // posición exacta en formato EPUB CFI
  porcentaje: number; // de 0 a 100
  capitulo?: string;
  leidoEn: string; // fecha ISO de la última vez que se leyó
  dispositivoId: string;
}

/** Lo que se lee de dentro del EPUB al añadirlo. */
export interface Metadatos {
  titulo: string;
  autor: string;
  idioma?: string;
  portada?: Blob;
  color?: string; // color dominante de la portada, si la hay
  datos?: DatosEpub; // solo al añadirlo: para eso hay que recorrer todo el texto
}

/**
 * Un día de lectura de un libro en un dispositivo. Es la materia prima de «el registro»
 * (la historia de lectura por años): lo que no se guarda el día que pasa, no se recupera.
 * Cada dispositivo aporta sus propios días; se sincronizarán como lecturas/{dispositivoId}.json.
 */
export interface DiaDeLectura {
  libroId: string;
  dia: string; // fecha local AAAA-MM-DD
  dispositivoId: string;
  desdeFraccion: number; // de 0 a 1: lo más atrás que se estuvo ese día
  hastaFraccion: number; // de 0 a 1: lo más adelante que se llegó ese día
  tramoDesconocido?: boolean; // la v0.3 podía guardar NaN mientras se calculaba una página
  minutos: number; // tiempo aproximado de lectura (las pausas largas no cuentan)
  actualizadoEn: string; // fecha ISO del último paso de página registrado
}
