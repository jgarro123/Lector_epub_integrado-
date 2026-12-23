// Que la pantalla no se apague mientras se lee. Leyendo no se toca nada durante minutos, y Android
// cree que la tableta está olvidada. Lo atiende un complemento de Android (PantallaPlugin.kt).
import { invoke, isTauri } from "@tauri-apps/api/core";
import { detectarPlataforma } from "./actualizaciones";

const CLAVE = "mi-lector.pantalla-encendida"; // en este dispositivo, como el resto de «La página»

export class PantallaEncendida {
  private leyendo = false;
  private turno = Promise.resolve();

  /** `mantener` cambia la pantalla del dispositivo. Sin él (PC y navegador) no hay nada que ajustar. */
  constructor(private mantener?: (encendida: boolean) => Promise<unknown>) {}

  get disponible() {
    return !!this.mantener;
  }

  /** De partida, encendida: solo se guarda si alguien la apaga. */
  get activa() {
    return localStorage.getItem(CLAVE) !== "no";
  }

  elegir(activa: boolean) {
    if (activa) localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, "no");
    this.aplicar();
  }

  /** Hay un libro delante, o se volvió a la biblioteca. */
  alLeer(leyendo: boolean) {
    this.leyendo = leyendo;
    this.aplicar();
  }

  private aplicar() {
    const { mantener } = this;
    if (!mantener) return;
    const encendida = this.leyendo && this.activa;
    // En orden: si se cruzaran dos avisos, la pantalla podría quedarse encendida en la biblioteca.
    this.turno = this.turno.then(() => mantener(encendida)).then(() => {}, error =>
      console.warn("No se pudo cambiar el apagado de la pantalla", error));
  }
}

export function pantallaDelDispositivo() {
  const android = isTauri() && detectarPlataforma() === "android";
  return new PantallaEncendida(android ? encendida => invoke("plugin:pantalla|mantener", { encendida }) : undefined);
}
