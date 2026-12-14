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
  nombreArchivo: string; // nombre con el que se añadió (solo informativo)
  tamano: number; // bytes del EPUB
  anadidoEn: string; // fecha ISO
  schemaVersion: number;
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
}
