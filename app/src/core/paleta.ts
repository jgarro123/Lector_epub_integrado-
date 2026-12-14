// La paleta del libro: 5 colores a mano para subrayar (§2.1). Se puede usar cualquier otro
// color de la paleta amplia; al hacerlo, entra al principio y sale el último.
// El orden de los que ya están no cambia al usarlos, para que no se muevan bajo el dedo.

export const TAMANO_PALETA = 5;

// Colores de partida, pensados para leerse bien sobre papel claro y oscuro.
// (El diseño puede ajustarlos: son solo el punto de partida de cada libro.)
export const PALETA_INICIAL = ["#f2c94c", "#8fcf7a", "#7fb8e6", "#f19a8e", "#bb9be6"];

export interface Paleta {
  libroId: string;
  colores: string[];
  actualizadoEn: string;
}

/** Devuelve la paleta tras usar `color`: igual si ya estaba; si es nuevo, entra al principio. */
export function usarColor(colores: string[], color: string): string[] {
  const normal = color.toLowerCase();
  if (colores.some((c) => c.toLowerCase() === normal)) return colores;
  return [normal, ...colores].slice(0, TAMANO_PALETA);
}
