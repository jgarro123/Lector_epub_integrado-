// La "huella" de un libro: el resumen SHA-256 de su archivo.
// El mismo archivo da siempre la misma huella, en cualquier dispositivo y con cualquier nombre,
// y es prácticamente imposible que dos archivos distintos den la misma. Por eso sirve de libroId.

export async function calcularLibroId(archivo: Blob | ArrayBuffer): Promise<string> {
  const bytes = archivo instanceof Blob ? await archivo.arrayBuffer() : archivo;
  const resumen = await crypto.subtle.digest("SHA-256", bytes);
  // Cada byte se escribe como dos cifras hexadecimales: 32 bytes → 64 caracteres.
  return Array.from(new Uint8Array(resumen), (b) => b.toString(16).padStart(2, "0")).join("");
}
