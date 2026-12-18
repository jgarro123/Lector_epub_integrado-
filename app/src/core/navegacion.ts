/** La coordenada es la de la página visible, no la del capítulo entero de foliate. */
export function zonaDeToque(x: number, ancho: number, rtl: boolean) {
  if (x < ancho / 3) return rtl ? "siguiente" : "anterior";
  if (x >= ancho * 2 / 3) return rtl ? "anterior" : "siguiente";
  return "centro";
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
