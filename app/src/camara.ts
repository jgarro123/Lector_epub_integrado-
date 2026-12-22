// La cámara y el lector de fotos. Los atiende un complemento de Android (FotoPlugin.kt); este archivo
// solo traduce sus respuestas. En Windows y en el navegador no hay cámara.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { detectarPlataforma } from "./actualizaciones";
import type { FotoLeida } from "./core/foto";

/** La foto derecha y reducida, con sus palabras. `imagen` sirve como dirección de un <img>. */
export interface Foto extends FotoLeida { imagen: string }

export interface Camara {
  /** Abre la cámara del sistema. Sin foto si la persona se arrepiente. */
  tomar(): Promise<Foto | undefined>;
  /** La foto que quedó a medias si Android cerró la app con la cámara abierta. */
  recuperar(): Promise<Foto | undefined>;
}

async function pedir(orden: "tomar" | "recuperar"): Promise<Foto | undefined> {
  const { jpg, ...foto } = await invoke<Partial<FotoLeida & { jpg: string }>>("plugin:foto|" + orden);
  return jpg ? { ...foto as FotoLeida, imagen: "data:image/jpeg;base64," + jpg } : undefined;
}

export function camaraDelDispositivo(): Camara | undefined {
  if (!isTauri() || detectarPlataforma() !== "android") return;
  return { tomar: () => pedir("tomar"), recuperar: () => pedir("recuperar") };
}
