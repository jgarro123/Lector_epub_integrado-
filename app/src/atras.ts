// El botón y el gesto Atrás de Android. Al escucharlo, Tauri deja de cerrar la app por su
// cuenta: cada Atrás deshace lo último que se abrió y solo en la biblioteca se sale.
import { exit, onBackButtonPress } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { detectarPlataforma } from "./actualizaciones";

/** `retroceder` devuelve false cuando ya no queda nada que cerrar. */
export async function escucharAtras(retroceder: () => boolean) {
  if (!isTauri() || detectarPlataforma() !== "android") return;
  try {
    await onBackButtonPress(() => {
      if (!retroceder()) void exit(0).catch(error => console.error("No se pudo salir de la app", error));
    });
  } catch (error) {
    // Sin el aviso, Android conserva su comportamiento de siempre.
    console.error("No se pudo escuchar el botón Atrás", error);
  }
}
