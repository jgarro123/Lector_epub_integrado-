// La letra de Juan en la espina: recortes de sus hojas de Las notas, del tamaño que pide cada ficha.
// Se dibujan en lienzos que se guardan y se vuelven a poner: al acercar, la espina se rehace muchas
// veces por segundo y una imagen que se cargara de nuevo parpadearía.
import type { TramoEscrito } from "./core/tramos";
import type { Nota } from "./core/notas";
import { CORTES, recortarAlrededor, recortarHoja, zonaConTinta, type NombreCorte } from "./core/recorte";

/** De dónde salen las hojas. Lo cumple `Escritas`. */
export interface FuenteEscrita {
  conTinta(nota: Nota): boolean;
  /** Solo lo que es de esa nota, si comparte la hoja con otras. */
  tramos(nota: Nota): TramoEscrito[];
  imagen(paginaId: string): Promise<Blob | undefined>;
}

const ANALISIS = 240; // ancho de la copia pequeña donde se busca la letra

/**
 * El nombre de lo ya recortado. Lleva sus límites, porque mover la etiqueta de al lado cambia lo que se
 * recorta de la misma imagen, y el cuadrito: con la misma franja, no se enseña lo mismo que de una cita.
 */
export const claveDeRecorte = (notaId: string, corte: NombreCorte, tramos: readonly TramoEscrito[]) =>
  corte + "|" + notaId + "|" + tramos.map(({ paginaId, marca, desde, hasta, cuadro: c }) =>
    [paginaId, marca, desde, hasta, ...(c ? ["cuadro", c.x, c.y, c.ancho, c.alto] : [])].join(":")).join();

/** `sinTinta`: se miró todo lo suyo y no hay nada escrito. Es distinto de que falte la imagen. */
interface Recorte { lienzos: HTMLCanvasElement[]; sinTinta: boolean }

export class LetraAMano {
  private listas = new Map<string, Recorte>();
  private enCurso = new Map<string, Promise<void>>();
  // De una en una: cada hoja abierta ocupa varios megas mientras se recorta.
  private cola: Promise<void> = Promise.resolve();

  constructor(private fuente: FuenteEscrita) {}

  /**
   * Pone la letra en cada hueco `[data-hoja]`. Lo que ya está recortado entra en el acto. Lo demás,
   * al llegar; hasta entonces, o si la hoja no está en este dispositivo, queda el texto del hueco.
   * Si la nota no tiene nada escrito en su parte, el hueco desaparece: no se inventa nada.
   */
  async colocar(raiz: ParentNode, nota: (id: string) => Nota | undefined) {
    await Promise.all([...raiz.querySelectorAll<HTMLElement>("[data-hoja]")].map(async hueco => {
      const suya = nota(hueco.dataset.hoja!);
      if (!suya) return;
      const corte = hueco.dataset.corte as NombreCorte;
      const { clave, tramos } = this.pedir(suya, corte);
      if (!this.listas.has(clave)) {
        await this.recortar(clave, tramos, corte);
        if (!hueco.isConnected) return;
      }
      const recorte = this.listas.get(clave);
      hueco.classList.toggle("sin-tinta", !!recorte?.sinTinta);
      if (!recorte?.lienzos.length) return;
      hueco.replaceChildren(...recorte.lienzos);
      hueco.classList.add("lista");
      hueco.classList.toggle("varias", tramos.length > recorte.lienzos.length);
    }));
  }

  /** Deja listos los recortes, para poder medir las fichas con su letra dentro. */
  async preparar(notas: readonly Nota[], corte: NombreCorte) {
    await Promise.all(notas.map(n => {
      const { clave, tramos } = this.pedir(n, corte);
      return this.listas.has(clave) ? undefined : this.recortar(clave, tramos, corte);
    }));
  }

  /** Olvida los recortes de una nota, y también los que aún esperaban turno. */
  soltar(notaId: string) {
    for (const guardados of [this.listas, this.enCurso]) {
      for (const clave of guardados.keys()) if (clave.split("|")[1] === notaId) guardados.delete(clave);
    }
  }

  /** Deja de recortar lo que ya no se va a ver. Lo que está hecho se conserva. */
  olvidarPendientes() {
    this.enCurso.clear();
  }

  vaciar() {
    this.listas.clear();
    this.enCurso.clear();
  }

  private pedir(nota: Nota, corte: NombreCorte) {
    const tramos = this.fuente.tramos(nota).filter(t => t.marca); // sin marca, su imagen no ha llegado
    return { tramos, clave: claveDeRecorte(nota.id, corte, tramos) };
  }

  private recortar(clave: string, tramos: readonly TramoEscrito[], corte: NombreCorte) {
    let tarea = this.enCurso.get(clave);
    if (tarea) return tarea;
    const todos = "todas" in CORTES[corte];
    tarea = this.cola = this.cola.then(async () => {
      if (this.enCurso.get(clave) !== tarea) return; // se cerró la espina
      const lienzos: HTMLCanvasElement[] = [];
      let vacios = 0;
      for (const tramo of tramos) {
        try {
          const imagen = await this.fuente.imagen(tramo.paginaId);
          if (!imagen) continue;
          const lienzo = await dibujar(imagen, corte, tramo);
          if (lienzo) lienzos.push(lienzo);
          else vacios++;
        } catch (error) {
          console.warn("No se pudo mostrar una hoja escrita a mano", error);
        }
        // Para una ficha basta el comienzo, que puede estar en la página siguiente a la de su etiqueta.
        if (lienzos.length && !todos) break;
      }
      lienzos.forEach((lienzo, i) => {
        lienzo.setAttribute("role", "img");
        lienzo.setAttribute("aria-label", lienzos.length > 1 ? `Escrita a mano, página ${i + 1} de ${lienzos.length}` : "Escrita a mano");
      });
      if (this.enCurso.get(clave) !== tarea) return;
      this.enCurso.delete(clave);
      this.listas.set(clave, { lienzos, sinTinta: vacios > 0 && vacios === tramos.length });
    });
    this.enCurso.set(clave, tarea);
    return tarea;
  }
}

/** Nada si es la parte de una nota en una hoja compartida y ahí no hay tinta. De un cuadrito, siempre lo que lo rodea. */
async function dibujar(imagen: Blob, nombre: NombreCorte, { desde, hasta, parcial, cuadro }: TramoEscrito) {
  const mapa = await createImageBitmap(imagen);
  try {
    const lienzo = (ancho: number, alto: number) => {
      const el = document.createElement("canvas");
      el.width = Math.max(1, Math.round(ancho));
      el.height = Math.max(1, Math.round(alto));
      const c = el.getContext("2d", { willReadFrequently: ancho === ANALISIS })!;
      c.imageSmoothingQuality = "high";
      return { el, c };
    };
    const pequena = lienzo(ANALISIS, ANALISIS * mapa.height / mapa.width);
    const { width: w, height: h } = pequena.el;
    pequena.c.fillStyle = "white"; // si la hoja viniera sin papel
    pequena.c.fillRect(0, 0, w, h);
    pequena.c.drawImage(mapa, 0, 0, w, h);
    // Una fila de margen junto a cada etiqueta: su borde, difuminado al reducir, parecería letra.
    const franja = { desde: desde ? Math.min(h, Math.ceil(desde * h) + 1) : 0, hasta: hasta < 1 ? Math.floor(hasta * h) - 1 : h };
    const { zona, claro, vacia } = zonaConTinta(pequena.c.getImageData(0, 0, w, h).data, w, h, franja);
    if (vacia && parcial && !cuadro) return;

    const corte = CORTES[nombre];
    const r = cuadro
      ? recortarAlrededor({ x: cuadro.x * w, y: cuadro.y * h, ancho: cuadro.ancho * w, alto: cuadro.alto * h }, w, h, corte, franja)
      : recortarHoja(zona, w, h, corte, franja);
    const escala = mapa.width / w;
    const ancho = Math.min(corte.ancho, r.ancho * escala); // nunca más grande que el original
    const { el, c } = lienzo(ancho, ancho * r.alto / r.ancho);
    c.fillStyle = "white";
    c.fillRect(0, 0, el.width, el.height);
    c.drawImage(mapa, r.x * escala, r.y * escala, r.ancho * escala, r.alto * escala, 0, 0, el.width, el.height);
    // Donde la letra sigue, se desvanece en vez de cortarse en seco.
    if (r.sigueAbajo) {
      c.globalCompositeOperation = "destination-out";
      const g = c.createLinearGradient(0, el.height * 0.75, 0, el.height);
      g.addColorStop(0, "transparent");
      g.addColorStop(1, "black");
      c.fillStyle = g;
      c.fillRect(0, 0, el.width, el.height);
    }
    el.dataset.papel = claro ? "claro" : "oscuro";
    return el;
  } finally {
    mapa.close();
  }
}
