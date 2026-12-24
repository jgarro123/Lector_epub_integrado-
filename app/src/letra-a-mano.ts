// La letra de Juan en la espina: recortes de sus hojas de Las notas, del tamaño que pide cada ficha.
// Se dibujan en lienzos que se guardan y se vuelven a poner: al acercar, la espina se rehace muchas
// veces por segundo y una imagen que se cargara de nuevo parpadearía.
import type { PaginaEscrita } from "./core/escritas";
import type { Nota } from "./core/notas";
import { CORTES, recortarHoja, zonaConTinta, type NombreCorte } from "./core/recorte";

/** De dónde salen las hojas. Lo cumple `Escritas`. */
export interface FuenteEscrita {
  conTinta(nota: Nota): boolean;
  paginas(nota: Nota): PaginaEscrita[];
  imagen(paginaId: string): Promise<Blob | undefined>;
}

const ANALISIS = 240; // ancho de la copia pequeña donde se busca la letra

export class LetraAMano {
  private listas = new Map<string, HTMLCanvasElement[]>();
  private enCurso = new Map<string, Promise<void>>();
  // De una en una: cada hoja abierta ocupa varios megas mientras se recorta.
  private cola: Promise<void> = Promise.resolve();

  constructor(private fuente: FuenteEscrita) {}

  /**
   * Pone la letra en cada hueco `[data-hoja]`. Lo que ya está recortado entra en el acto. Lo demás,
   * al llegar; hasta entonces, o si la hoja no está en este dispositivo, queda el texto del hueco.
   */
  async colocar(raiz: ParentNode, nota: (id: string) => Nota | undefined) {
    await Promise.all([...raiz.querySelectorAll<HTMLElement>("[data-hoja]")].map(async hueco => {
      const suya = nota(hueco.dataset.hoja!);
      if (!suya) return;
      const corte = hueco.dataset.corte as NombreCorte;
      const { clave, paginas } = this.pedir(suya, corte);
      if (!this.listas.has(clave)) {
        await this.recortar(clave, paginas, corte);
        if (!hueco.isConnected) return;
      }
      const lienzos = this.listas.get(clave);
      if (!lienzos?.length) return;
      hueco.replaceChildren(...lienzos);
      hueco.classList.add("lista");
      hueco.classList.toggle("varias", paginas.length > lienzos.length);
    }));
  }

  /** Deja listos los recortes, para poder medir las fichas con su letra dentro. */
  async preparar(notas: readonly Nota[], corte: NombreCorte) {
    await Promise.all(notas.map(n => {
      const { clave, paginas } = this.pedir(n, corte);
      return this.listas.has(clave) ? undefined : this.recortar(clave, paginas, corte);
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
    const paginas = this.fuente.paginas(nota).filter(p => p.marca); // sin marca, su imagen no ha llegado
    return { paginas, clave: corte + "|" + nota.id + "|" + paginas.map(p => p.paginaId + ":" + p.marca).join() };
  }

  private recortar(clave: string, paginas: readonly PaginaEscrita[], corte: NombreCorte) {
    let tarea = this.enCurso.get(clave);
    if (tarea) return tarea;
    const elegidas = "todas" in CORTES[corte] ? paginas : paginas.slice(0, 1);
    tarea = this.cola = this.cola.then(async () => {
      if (this.enCurso.get(clave) !== tarea) return; // se cerró la espina
      const lienzos: HTMLCanvasElement[] = [];
      for (const [i, { paginaId }] of elegidas.entries()) {
        try {
          const imagen = await this.fuente.imagen(paginaId);
          if (!imagen) continue;
          const lienzo = await dibujar(imagen, corte);
          lienzo.setAttribute("role", "img");
          lienzo.setAttribute("aria-label", elegidas.length > 1 ? `Escrita a mano, página ${i + 1} de ${elegidas.length}` : "Escrita a mano");
          lienzos.push(lienzo);
        } catch (error) {
          console.warn("No se pudo mostrar una hoja escrita a mano", error);
        }
      }
      if (this.enCurso.get(clave) !== tarea) return;
      this.enCurso.delete(clave);
      this.listas.set(clave, lienzos);
    });
    this.enCurso.set(clave, tarea);
    return tarea;
  }
}

async function dibujar(imagen: Blob, nombre: NombreCorte) {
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
    const { zona, claro } = zonaConTinta(pequena.c.getImageData(0, 0, w, h).data, w, h);

    const corte = CORTES[nombre];
    const r = recortarHoja(zona, w, h, corte);
    const escala = mapa.width / w;
    const ancho = Math.min(corte.ancho, r.ancho * escala); // nunca más grande que el original
    const { el, c } = lienzo(ancho, ancho * r.alto / r.ancho);
    c.fillStyle = "white";
    c.fillRect(0, 0, el.width, el.height);
    c.drawImage(mapa, r.x * escala, r.y * escala, r.ancho * escala, r.alto * escala, 0, 0, el.width, el.height);
    // Donde la letra sigue, se desvanece en vez de cortarse en seco.
    c.globalCompositeOperation = "destination-out";
    const desvanecer = (x0: number, y0: number, x1: number, y1: number) => {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, "transparent");
      g.addColorStop(1, "black");
      c.fillStyle = g;
      c.fillRect(0, 0, el.width, el.height);
    };
    if (r.sigueDerecha) desvanecer(el.width * 0.8, 0, el.width, 0);
    if (r.sigueAbajo) desvanecer(0, el.height * 0.75, 0, el.height);
    el.dataset.papel = claro ? "claro" : "oscuro";
    return el;
  } finally {
    mapa.close();
  }
}
