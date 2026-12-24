// El puente con Las notas. Lo atiende un complemento de Android (LasNotasPlugin.kt); este archivo
// solo traduce sus respuestas. En Windows, en el celular y en el navegador no hay puente.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { detectarPlataforma } from "./actualizaciones";
import { CONTRATO, type EnlaceEscrito, type EstadoEscrita, type TipoEscrita } from "./core/escritas";

/** Por qué no se pudo usar Las notas. "lista" significa que todo está en orden. */
export type EstadoLasNotas = "lista" | "sin-enlaces" | "ocupada" | "no-instalada" | "antigua" | "desconocida" | "error";

export interface Peticion {
  tipo: TipoEscrita;
  cuadernoId: string;
  libroId: string;
  yaVista: boolean;
  libro: string;
  nombre: string;
  cita?: string;
  // El enlace que debe quedar en la hoja de un cuaderno. Los dos van juntos (docs/cuadernos-enlazados.md §5.2).
  enlaceId?: string;
  enlaceTexto?: string;
  enlaceLetra?: string; // con qué letra se está leyendo, para que la cita se vea como en el libro (§5.1 de la espina)
  portada?: Blob; // para la carpeta del libro; la nota se abre igual sin ella
}

export interface Vuelta {
  cuadernoId: string;
  libroId?: string;
  enlaceId?: string; // se tocó un enlace de la hoja, o se vuelve de escribir junto a él
}

export interface CuadernoLeido { cuadernoId: string; estado: EstadoEscrita; marca: string }
export interface PaginaLeida { paginaId: string; marca: string; escrita: boolean; estado: EstadoEscrita }
/** `forma` llega tal cual la diga Las notas: una versión futura podría tener otras. */
export interface EnlaceLeido extends Omit<EnlaceEscrito, "forma"> { paginaId: string; forma?: string }
/** `funciones`: lo que esta versión de Las notas sabe hacer además del acuerdo original. */
export interface Lectura { cuadernos: CuadernoLeido[]; funciones: string[] }

/** Se está escribiendo, dibujando o guardando en Las notas: contestará si se pregunta más tarde. */
export class Ocupada extends Error {}

export interface LasNotas {
  comprobar(): Promise<EstadoLasNotas>;
  abrir(peticion: Peticion): Promise<EstadoLasNotas>;
  recogerVuelta(): Promise<Vuelta | undefined>;
  cuadernos(): Promise<Lectura>;
  paginas(cuadernoId: string): Promise<PaginaLeida[]>;
  enlaces(cuadernoId: string): Promise<EnlaceLeido[]>;
  imagen(paginaId: string): Promise<Blob>;
}

const llamar = <T>(orden: string, datos?: Record<string, unknown>) => invoke<T>("plugin:lasnotas|" + orden, datos);

/** Leer puede encontrarse Las notas ocupada, y entonces contesta solo eso. */
async function leer<T>(orden: string, datos?: Record<string, unknown>): Promise<T> {
  const respuesta = await llamar<T & { ocupada?: boolean }>(orden, datos);
  if (respuesta.ocupada) throw new Ocupada();
  return respuesta;
}

// La portada de la biblioteca es una miniatura de unos 50 KB. Si algún día no se pudo reducir, se guardó la
// imagen original: una enorme, o de un formato que Android no abre, no merece retrasar la nota.
const MAXIMO_PORTADA = 1024 * 1024;
const TIPOS_PORTADA = ["image/jpeg", "image/png", "image/webp"];

/** La portada en base64, que es como viaja hasta el complemento. undefined si no se puede enviar. */
export async function prepararPortada(portada?: Blob): Promise<string | undefined> {
  if (!portada?.size || portada.size > MAXIMO_PORTADA || !TIPOS_PORTADA.includes(portada.type)) return;
  try {
    const bytes = new Uint8Array(await portada.arrayBuffer());
    let texto = "";
    // Por trozos: pasar todos los bytes de una vez agotaría los argumentos de la función.
    for (let i = 0; i < bytes.length; i += 8192) texto += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(texto);
  } catch (error) {
    console.warn("No se pudo preparar la portada", error);
  }
}

const complemento: LasNotas = {
  comprobar: async () => (await llamar<{ estado: EstadoLasNotas }>("comprobar")).estado,
  async abrir({ portada, ...peticion }) {
    const datos = { contrato: CONTRATO, ...peticion, portada: await prepararPortada(portada) };
    return (await llamar<{ estado: EstadoLasNotas }>("abrir", datos)).estado;
  },
  async recogerVuelta() {
    const { cuadernoId, libroId, enlaceId } = await llamar<Partial<Vuelta>>("recoger_vuelta");
    return cuadernoId ? { cuadernoId, libroId, enlaceId } : undefined;
  },
  async cuadernos() {
    const { contrato, cuadernos, funciones } =
      await leer<{ contrato: number; cuadernos: CuadernoLeido[]; funciones?: string }>("cuadernos");
    // Con un acuerdo más nuevo no sabemos qué significan sus datos: mejor no tocar lo guardado.
    if (contrato !== CONTRATO) throw new Error("Las notas habla la versión " + contrato + " del acuerdo.");
    return { cuadernos, funciones: (funciones ?? "").split(",").map(f => f.trim()).filter(Boolean) };
  },
  paginas: async cuadernoId => (await leer<{ paginas: PaginaLeida[] }>("paginas", { cuadernoId })).paginas,
  enlaces: async cuadernoId => (await leer<{ enlaces: EnlaceLeido[] }>("enlaces", { cuadernoId })).enlaces,
  async imagen(paginaId) {
    const { webp } = await leer<{ webp?: string }>("imagen", { paginaId });
    if (!webp) throw new Error("Las notas no entregó la imagen.");
    return new Blob([Uint8Array.from(atob(webp), c => c.charCodeAt(0))], { type: "image/webp" });
  },
};

/** Se escribe solo en la tablet: 600 puntos es el lado corto desde el que Android la considera así. */
export function puenteConLasNotas(): LasNotas | undefined {
  const tablet = Math.min(screen.width, screen.height) >= 600;
  return isTauri() && detectarPlataforma() === "android" && tablet ? complemento : undefined;
}

export const EXPLICACION: Record<Exclude<EstadoLasNotas, "lista">, string> = {
  "no-instalada": "Para escribir a mano hace falta la app Las notas en esta tablet.",
  // No dice «actualiza»: la versión que lo admite puede no haber salido todavía.
  "sin-enlaces": "Tu versión de Las notas todavía no escribe a mano en los cuadernos desde aquí. Puedes teclear la nota, o elegir «Suelta» para usar el lápiz.",
  ocupada: "Las notas está terminando de guardar. Vuelve a tocar el lápiz en un momento.",
  antigua: "Actualiza Las notas para poder escribir a mano desde aquí.",
  desconocida: "La app Las notas de esta tablet no es la original. No se le envió nada.",
  error: "No se pudo abrir Las notas. Vuelve a intentarlo.",
};
