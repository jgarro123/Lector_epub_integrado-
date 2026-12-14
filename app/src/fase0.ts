// Prueba de la Fase 0: demostrar que el PC y la tablet leen y escriben en el mismo Drive.
//
// Cada dispositivo escribe SOLO su propio archivo ("prueba-fase0-<id>.json"), igual que hará el
// sistema de notas (especificación §5), y después lee los de todos. Si en el PC ves la última
// escritura de la tablet (y al revés), la base del sistema compartido funciona.
import type { Drive } from "./drive";

export const PREFIJO = "prueba-fase0-";

export interface RegistroPrueba {
  dispositivoId: string;
  dispositivo: string; // nombre legible: "PC" o "Tablet Android"
  escritoEn: string; // fecha y hora en formato ISO
  veces: number; // cuántas veces ha escrito este dispositivo
}

export async function probarDrive(
  drive: Drive,
  dispositivoId: string,
  dispositivo: string,
  ahora = new Date(),
): Promise<RegistroPrueba[]> {
  const nombrePropio = `${PREFIJO}${dispositivoId}.json`;
  const archivos = await drive.buscar(PREFIJO);
  const propio = archivos.find((a) => a.name === nombrePropio);

  // 1. Escribir: leemos lo anterior (si existe) para sumar una escritura más.
  const anterior = propio ? await drive.leerJson<RegistroPrueba>(propio.id) : undefined;
  const nuevo: RegistroPrueba = {
    dispositivoId,
    dispositivo,
    escritoEn: ahora.toISOString(),
    veces: (anterior?.veces ?? 0) + 1,
  };
  if (propio) await drive.actualizarJson(propio.id, nuevo);
  else await drive.crearJson(nombrePropio, nuevo);

  // 2. Leer los archivos de los demás dispositivos (el nuestro ya lo tenemos en memoria).
  const otros = await Promise.all(
    archivos.filter((a) => a.name !== nombrePropio).map((a) => drive.leerJson<RegistroPrueba>(a.id)),
  );

  // Lo más reciente primero.
  return [nuevo, ...otros].sort((a, b) => b.escritoEn.localeCompare(a.escritoEn));
}
