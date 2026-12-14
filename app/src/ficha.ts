// Pequeñas piezas de presentación del estilo «Ficha» (ver docs/diseno.md).

/**
 * Signatura de un libro: como la de una biblioteca, pero sacada de su huella (libroId,
 * el SHA-256 del archivo). Son sus 8 primeros caracteres en dos grupos: «a3f9·c21e».
 * Es estable: el mismo archivo tiene la misma signatura en la tablet y en el PC.
 */
export function signatura(libroId: string): string {
  const hex = libroId.toLowerCase().replace(/[^0-9a-f]/g, "").slice(0, 8);
  if (hex.length < 8) return "";
  return `${hex.slice(0, 4)}·${hex.slice(4)}`;
}
