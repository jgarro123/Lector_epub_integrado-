// «Una nota te encuentra»: qué nota sale y cómo se cuenta su historia. Todo puro, sin pantalla.
// El azar es en el tiempo (especificación §8.3, «D bis»): primero se sortea un momento de la
// historia y después la nota más cercana. Así, un mes en que se subrayó mucho no ahoga a un año
// tranquilo.
import type { Nota } from "./notas";

/** Para ajustar con el uso. Las duraciones van en días. */
export const AZAR = {
  probReciente: 0.2, // una de cada cinco veces se mira solo lo reciente…
  ventanaRecienteDias: 56, // …que son las últimas 8 semanas
  sesgoPasado: 0.7, // 1 sería uniforme; más bajo, más pesa el pasado lejano
  descansoDias: 30, // una nota mostrada no vuelve antes, si hay otra
};

const DIA = 86_400_000;

/** Un subrayado solo es una nota completa. Un marcador sin texto no tiene nada que contar. */
export function puedeEncontrarte(n: Nota) {
  if (n.borrado || n.autor !== "yo" || n.tipo === "consulta") return false;
  return !!n.contenido.trim() || (n.tipo === "subrayado" && !!n.ancla?.cita.trim());
}

/**
 * Elige una nota. `vistas` dice cuándo se mostró cada una por última vez en este dispositivo.
 * Devuelve undefined si no hay ninguna, o si la única es la que se acaba de mostrar.
 */
export function elegirNota(notas: readonly Nota[], vistas: ReadonlyMap<string, string>, ahora: Date,
  azar: () => number = Math.random, parametros: Partial<typeof AZAR> = {}): Nota | undefined {
  const { probReciente, ventanaRecienteDias, sesgoPasado, descansoDias } = { ...AZAR, ...parametros };
  const edad = (iso: string) => Math.max(0, (ahora.getTime() - Date.parse(iso)) / DIA);
  const todas = notas.filter(puedeEncontrarte).map(nota => ({
    nota, edad: edad(nota.creadoEn) || 0, vista: vistas.get(nota.id) ?? "",
  }));
  const ultima = todas.reduce((max, n) => n.vista > max ? n.vista : max, "");
  const otras = todas.filter(n => !n.vista || n.vista !== ultima);
  const descansadas = otras.filter(n => !n.vista || edad(n.vista) >= descansoDias);
  const candidatas = descansadas.length ? descansadas : otras;
  if (!candidatas.length) return undefined;

  const historia = todas.reduce((max, n) => Math.max(max, n.edad), 0);
  let momento: number;
  if (historia <= ventanaRecienteDias) momento = azar() * historia;
  else if (azar() < probReciente) momento = azar() * ventanaRecienteDias;
  else momento = (1 - (1 - azar()) ** (1 / sesgoPasado)) * historia;

  let cercanas: typeof candidatas = [];
  let menor = Infinity;
  for (const n of candidatas) {
    const distancia = Math.abs(n.edad - momento);
    if (distancia < menor) [menor, cercanas] = [distancia, [n]];
    else if (distancia === menor) cercanas.push(n);
  }
  return cercanas[Math.min(cercanas.length - 1, Math.floor(azar() * cercanas.length))].nota;
}

// ——— La historia de la nota, contada como se la contaría alguien ———

const NUMEROS = ["cero", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez",
  "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte"];
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
  "octubre", "noviembre", "diciembre"];
const anos = (n: number) => `${NUMEROS[n] ?? "muchos"} ${n === 1 ? "año" : "años"}`;

/** «hoy», «hace tres semanas», «en marzo», «hace dos años, en marzo». En hora local. */
export function haceCuanto(iso: string, ahora: Date): string {
  const f = new Date(iso);
  const diaDe = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DIA;
  const dias = diaDe(ahora) - diaDe(f);
  if (!(dias > 0)) return "hoy";
  if (dias === 1) return "ayer";
  if (dias < 7) return `hace ${NUMEROS[dias]} días`;
  if (dias < 14) return "hace una semana";
  if (dias < 56) return `hace ${NUMEROS[Math.floor(dias / 7)]} semanas`;
  const mes = MESES[f.getMonth()];
  const saltos = ahora.getFullYear() - f.getFullYear();
  if (saltos && f.getMonth() === ahora.getMonth() && f.getDate() === ahora.getDate()) {
    return `un día como hoy, hace ${anos(saltos)}`;
  }
  if (!saltos) return `en ${mes}`;
  if (saltos === 1) return `en ${mes} del año pasado`;
  // De diciembre a enero cambia el año, pero no ha pasado un año entero.
  const aunNo = ahora.getMonth() < f.getMonth() || (ahora.getMonth() === f.getMonth() && ahora.getDate() < f.getDate());
  const enteros = saltos - (aunNo ? 1 : 0);
  return enteros === 1 ? `hace más de un año, en ${mes}` : `hace ${anos(enteros)}, en ${mes}`;
}

// El lugar se dice como se recuerda un libro, no con un porcentaje.
export function parteDelLibro(fraccion: number) {
  if (fraccion < 0.1) return "al comienzo del libro";
  if (fraccion < 0.4) return "en la primera mitad del libro";
  if (fraccion <= 0.6) return "hacia la mitad del libro";
  if (fraccion < 0.9) return "en la segunda mitad del libro";
  return "cerca del final del libro";
}

/** `equipo`: «la tablet», si se escribió en otro dispositivo. En este mismo no hace falta decirlo. */
export function relato(nota: Nota, ahora: Date, equipo?: string): string {
  const cuando = haceCuanto(nota.creadoEn, ahora);
  const lugar = nota.ancla && Number.isFinite(nota.ancla.fraccion) ? ", " + parteDelLibro(nota.ancla.fraccion) : "";
  const frases = {
    subrayado: (nota.contenido.trim() ? "La escribiste " : "Lo subrayaste ") + cuando + lugar,
    nota_margen: `La escribiste al margen ${cuando}${lugar}`,
    marcador: `Doblaste esta página ${cuando}${lugar}`,
    nota_capitulo: `La escribiste ${cuando}, sobre ${nota.capitulo ? "«" + nota.capitulo + "»" : "un capítulo"}`,
    nota_libro: `La escribiste ${cuando}, en el cuaderno ${nota.capituloCfi ? "de " + (nota.capitulo ? "«" + nota.capitulo + "»" : "un capítulo") : "del libro"}`,
    consulta: `La escribiste ${cuando}`,
  };
  return frases[nota.tipo] + "." + (equipo ? ` Leías en ${equipo}.` : "");
}
