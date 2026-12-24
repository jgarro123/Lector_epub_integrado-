// Las notas: el corazón de MI lector. Aquí está su forma y las reglas para crearlas,
// editarlas y borrarlas, sin pantalla ni base de datos (es parte del núcleo compartido).
// El modelo completo está en la especificación §2.5 y en el draw.io (pestaña 6).
import { SCHEMA_VERSION } from "./modelo";

export type TipoNota = "subrayado" | "nota_margen" | "nota_capitulo" | "nota_libro" | "marcador" | "consulta";
export type EstiloMarca = "fondo" | "linea" | "ondulado";

/** Dónde está la nota dentro del libro. */
export interface Ancla {
  cfi: string; // posición exacta en formato EPUB CFI: es la que manda
  continuaciones?: string[]; // un CFI más por cada documento del EPUB que cruza el pasaje
  fraccion: number; // de 0 a 1, para dibujar la regla y la espina sin abrir el libro
  fraccionFin?: number; // última página del rango, también si cruza documentos del EPUB
  cita: string; // el texto subrayado
  prefijo: string; // unas palabras antes y después, para reencontrar el texto
  sufijo: string; //   si el cfi deja de funcionar (enfoque W3C Web Annotation)
}

export interface Nota {
  id: string;
  libroId: string;
  autor: "yo" | "claude";
  dispositivoId: string; // dónde se creó
  tipo: TipoNota;
  capitulo?: string; // título del índice para capítulos y marcadores
  // El inicio de su capítulo, en una entrada del cuaderno de ese capítulo. Sin él, es del cuaderno del
  // libro. No cambia nunca: pasar una nota de un cuaderno a otro es crear otra entrada.
  capituloCfi?: string;
  ancla?: Ancla; // en el cuaderno del libro, solo si la entrada lleva a un pasaje
  color?: string; // hex; las notas de Claude no usan color (§3.4)
  estilo?: EstiloMarca;
  contenido: string; // Markdown sencillo; "" en un subrayado sin nota
  etiquetas: string[];
  enlaces: string[]; // ids de otras notas. En una entrada de cuaderno, la del pasaje al que lleva,
    // o el suyo propio si solo lleva a un lugar del libro (core/cuadernos.ts, esDeLugar)
  respondeA?: string; // id de la nota a la que responde (hilos)
  consulta?: { pregunta: string; estado: "pendiente" | "respondida" };
  creadoEn: string; // INMUTABLE: nunca cambia (§2.2.1)
  actualizadoEn: string;
  version: number; // sube con cada cambio: en la sincronización gana la mayor
  borrado: boolean; // borrado lógico, para que el borrado también se sincronice
  schemaVersion: number;
}

export interface DatosNota {
  libroId: string;
  dispositivoId: string;
  ahora?: Date;
  id?: string;
}

function notaNueva(datos: DatosNota, tipo: TipoNota): Nota {
  const momento = (datos.ahora ?? new Date()).toISOString();
  return {
    id: datos.id ?? crypto.randomUUID(),
    libroId: datos.libroId,
    autor: "yo",
    dispositivoId: datos.dispositivoId,
    tipo,
    contenido: "",
    etiquetas: [],
    enlaces: [],
    creadoEn: momento,
    actualizadoEn: momento,
    version: 1,
    borrado: false,
    schemaVersion: SCHEMA_VERSION,
  };
}

export function crearSubrayado(datos: DatosNota & { ancla: Ancla; color: string; estilo?: EstiloMarca }): Nota {
  return { ...notaNueva(datos, "subrayado"), ancla: datos.ancla, color: datos.color, estilo: datos.estilo ?? "fondo" };
}

export function crearNotaMargen(datos: DatosNota & { ancla: Ancla }): Nota {
  return { ...notaNueva(datos, "nota_margen"), ancla: datos.ancla };
}

export function crearNotaCapitulo(datos: DatosNota & { ancla: Ancla; capitulo: string }): Nota {
  return { ...notaNueva(datos, "nota_capitulo"), ancla: datos.ancla, capitulo: datos.capitulo };
}

/** El lugar basta para guardar un marcador. La nota se puede añadir más adelante. */
export function crearMarcador(datos: DatosNota & { ancla: Ancla; capitulo: string }): Nota {
  return { ...notaNueva(datos, "marcador"), ancla: datos.ancla, capitulo: datos.capitulo };
}

export function crearEntradaCuaderno(datos: DatosNota): Nota {
  return notaNueva(datos, "nota_libro");
}

export type CambiosNota = Partial<Pick<Nota, "contenido" | "color" | "estilo" | "etiquetas" | "enlaces">>;

/**
 * Aplica cambios a una nota. Sube la versión y la fecha de actualización, pero nunca toca
 * creadoEn. Si la persona edita una nota de Claude, pasa a ser suya (§3.4, punto 11).
 */
export function editarNota(nota: Nota, cambios: CambiosNota, ahora = new Date()): Nota {
  return {
    ...nota,
    ...cambios,
    autor: "yo",
    creadoEn: nota.creadoEn,
    actualizadoEn: ahora.toISOString(),
    version: nota.version + 1,
  };
}

/** Borrado lógico: la nota queda marcada (y con versión nueva) para que el borrado viaje. */
export function borrarNota(nota: Nota, ahora = new Date()): Nota {
  return { ...nota, borrado: true, actualizadoEn: ahora.toISOString(), version: nota.version + 1 };
}

/**
 * Deshace un borrado. No pasa por editarNota porque recuperar no es editar: una nota de Claude
 * sigue siendo de Claude. La versión sube para ganarle al borrado si este ya viajó a otro dispositivo.
 */
export function restaurarNota(nota: Nota, ahora = new Date()): Nota {
  return { ...nota, borrado: false, actualizadoEn: ahora.toISOString(), version: nota.version + 1 };
}

/** El color del subrayado más reciente: con él empieza la siguiente nota. */
export function ultimoColor(notas: Iterable<Nota>): string | undefined {
  let reciente: Nota | undefined;
  for (const nota of notas) {
    if (nota.color && !nota.borrado && (!reciente || nota.creadoEn > reciente.creadoEn)) reciente = nota;
  }
  return reciente?.color;
}

/**
 * ¿No hay nada escrito en ella, ni con el teclado ni a mano? Toda la app lo pregunta aquí: quien
 * mirase solo el texto podría quitar de un toque una nota con tinta (docs/nota-escrita.md §5).
 */
export function estaVacia(nota: Nota, conTinta: boolean): boolean {
  return !conTinta && !nota.contenido.trim();
}

/** Una nota es «larga» (se muestra como ficha) si pasa de 280 caracteres o tiene varios párrafos. */
export function esLarga(contenido: string): boolean {
  const texto = contenido.trim();
  return texto.length > 280 || /\n\s*\n/.test(texto);
}

/** Las notas del texto se recorren por posición. El cuaderno tiene su propio orden. */
export function notasDelLibro(notas: Nota[], libroId: string): Nota[] {
  return notas
    .filter((n) => n.libroId === libroId && !n.borrado && n.tipo !== "nota_libro")
    .sort((a, b) => (a.ancla?.fraccion ?? 0) - (b.ancla?.fraccion ?? 0));
}

/** Lo del libro completo. Las entradas de un capítulo están en el cuaderno de ese capítulo. */
export function cuadernoDelLibro(notas: Nota[], libroId: string): Nota[] {
  return notas
    .filter((n) => n.libroId === libroId && !n.borrado && n.tipo === "nota_libro" && !n.capituloCfi)
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
}
