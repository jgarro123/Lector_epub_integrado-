/** La coordenada es la de la página visible, no la del capítulo entero de foliate. */
export function esToqueCentral(x: number, ancho: number) {
  return x >= ancho / 3 && x < ancho * 2 / 3;
}

export function posicionHojas(ancho: number, alto: number) {
  return ancho >= 900 && ancho > alto ? "lateral" : "abajo";
}

export interface EstadoDrive {
  activa: boolean;
  enCurso: boolean;
  sinConexion: boolean;
  revisar: boolean;
}

export function estadoSello({ activa, enCurso, sinConexion, revisar }: EstadoDrive) {
  if (sinConexion) return "sin-conexion";
  if (enCurso) return "sincronizando";
  if (revisar) return "revisar";
  return activa ? "al-dia" : "sin-conexion";
}

/** Dónde cae el dedo sobre la regla del pie, de 0 a 1, aunque se salga por los extremos. */
export function fraccionDeRegla(x: number, izquierda: number, ancho: number) {
  return ancho > 0 ? Math.max(0, Math.min(1, (x - izquierda) / ancho)) : 0;
}

/** Nombre del capítulo que contiene ese punto del libro. Los capítulos vienen en orden. */
export function capituloEn(capitulos: readonly { etiqueta: string; fraccion: number }[], fraccion: number) {
  return [...capitulos].reverse().find(c => c.fraccion <= fraccion)?.etiqueta;
}

/**
 * Cuánto se corre la página a la izquierda para que un panel lateral no tape lo que se lee.
 * `texto` es la columna que debe quedar a la vista; `libre`, el ancho que deja el panel.
 */
export function corrimiento(texto: { izquierda: number; derecha: number }, libre: number, aire = 12) {
  const falta = texto.derecha + aire - libre;
  // Nunca se esconde el comienzo de las líneas por enseñar el final.
  return Math.max(0, Math.round(Math.min(falta, texto.izquierda - aire)));
}
