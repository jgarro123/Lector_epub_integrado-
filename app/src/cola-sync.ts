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
export function alGuardarCambio(avisar: () => void) {
  avisos.addEventListener("cambio", avisar);
  return () => avisos.removeEventListener("cambio", avisar);
}

export function encolar(tx: IDBTransaction, registro: Registro, avisar = true) {
  const clave = claveCambio(registro);
  const pendiente: Pendiente = { ...registro, clave, marca: crypto.randomUUID() };
  tx.objectStore("datos").put(pendiente, clave);
  // El avance y los minutos se envían juntos al salir o con el ciclo periódico.
  if (avisar && registro.tipo !== "progreso" && registro.tipo !== "lecturas") {
    tx.addEventListener("complete", () => avisos.dispatchEvent(new Event("cambio")));
  }
}
