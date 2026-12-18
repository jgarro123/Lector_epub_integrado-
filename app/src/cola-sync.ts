// La marca y el cambio local se escriben en la misma transacción. Si llega
// otra edición con la red en curso, tendrá una marca distinta y seguirá en cola.
import type { DatosCompartidos } from "./core/sincronizacion";

type Tipo = Exclude<keyof DatosCompartidos, "dispositivos">;
type Registro = { [K in Tipo]: { tipo: K; fila: DatosCompartidos[K][number] } }[Tipo];
export type Pendiente = Registro & { clave: string; marca: string };

export const rangoPendientes = () => IDBKeyRange.bound("pendiente:", "pendiente:\uffff");
export function claveCambio({ tipo, fila }: Registro): string {
  if (tipo === "notas") return "pendiente:notas:" + fila.id;
  if (tipo === "lecturas") return "pendiente:lecturas:" + JSON.stringify([fila.libroId, fila.dia, fila.dispositivoId]);
  return "pendiente:" + tipo + ":" + fila.libroId;
}

const avisos = new EventTarget();
export function alGuardarCambio(avisar: (registro: Registro) => void) {
  const escuchar = (evento: Event) => avisar((evento as CustomEvent<Registro>).detail);
  avisos.addEventListener("cambio", escuchar);
  return () => avisos.removeEventListener("cambio", escuchar);
}

export function encolar(tx: IDBTransaction, registro: Registro, avisar = true) {
  const clave = claveCambio(registro);
  const pendiente: Pendiente = { ...registro, clave, marca: crypto.randomUUID() };
  tx.objectStore("datos").put(pendiente, clave);
  // El avance y los minutos se envían juntos al salir o con el ciclo periódico.
  if (avisar && registro.tipo !== "progreso" && registro.tipo !== "lecturas") {
    tx.addEventListener("complete", () => avisos.dispatchEvent(new CustomEvent("cambio", { detail: registro })));
  }
}
