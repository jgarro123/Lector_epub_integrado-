// Lo escrito a mano, visto desde MI lector: qué hojas hay, si tienen tinta y su última imagen.
// La tinta original vive en Las notas; aquí se guarda una copia para verla dentro del libro.
// Las de otros dispositivos llegan por Drive (sincronizar-escritas.ts) y aquí solo se muestran.
// Regla principal: lo que Las notas deja de mostrar NO se borra aquí. Podría ser la única copia.
import {
  cargarHoja, cargarHojaRecibida, cargarLibro, cargarNota, guardarEscrita, guardarNota, hojasRecibidas, listarEscritas, listarNotas,
  listarRecibidos,
} from "./almacen";
import {
  crearEscrita, enlaceValido, esSuHoja, etiqueta, idNotaGeneral, masRecientes, paginasDeLaNota, paginasVisibles, tieneTinta,
  type EnlaceEscrito, type Escrita, type EscritaPublicada, type PaginaEscrita,
} from "./core/escritas";
import { esEntradaEnlazada } from "./core/cuadernos";
import { hastaLaEtiqueta, hojaEntera, tramosDeEnlace, type TramoEscrito } from "./core/tramos";
import { crearEntradaCuaderno, editarNota, restaurarNota, type Nota } from "./core/notas";
import { Ocupada, type CuadernoLeido, type EstadoLasNotas, type LasNotas, type Peticion } from "./las-notas";

const REINTENTOS = 6;
// Las funciones de Las notas que MI lector sabe aprovechar.
const ENLACES = "enlaces"; // hace falta para escribir en un cuaderno
const CITA_COMPLETA = "cita-completa"; // admite 2000 letras en la etiqueta de un enlace, y no 300
const LETRA_CITA = "letra-cita"; // sabe escribir la cita con la letra del libro
const ENLACE_CUADRO = "enlace-cuadro"; // dice la forma de cada enlace

export class Escritas {
  private porId = new Map<string, Escrita>();
  private faltan = new Set<string>(); // se vieron alguna vez y Las notas ya no las tiene
  private recibidas: EscritaPublicada[] = []; // de otros dispositivos, primero la más reciente
  private descargadas = new Map<string, string>(); // página recibida → marca de la imagen que ya está aquí
  private lista: Promise<void>;
  private enCurso?: Promise<void>;
  private repetir = false;
  private pedidas = new Set<string>(); // entradas que se abrieron con el lápiz en esta sesión
  private funciones = new Set<string>(); // lo que dijo saber hacer la versión instalada de Las notas

  /** `alCambiar` avisa cuando llega tinta nueva, para volver a dibujar lo que esté abierto. */
  constructor(
    private dispositivo: Promise<string>,
    private puente: LasNotas | undefined,
    private alCambiar: () => void = () => {},
    private espera = 1500,
  ) {
    this.lista = Promise.all([
      listarEscritas().then(todas => { for (const e of todas) this.porId.set(e.cuadernoId, e); }),
      this.leerRecibidas(),
    ]).then(() => {})
      .catch(error => console.error("No se pudieron leer las hojas escritas a mano", error));
  }

  get puedeEscribir() {
    return !!this.puente;
  }

  /** Espera a que se lea lo guardado. Hasta entonces una nota con tinta parecería vacía. */
  preparadas() {
    return this.lista;
  }

  /** Llegaron hojas de otro dispositivo. */
  async recibir() {
    await this.leerRecibidas();
    this.alCambiar();
  }

  private async leerRecibidas() {
    const [recibidos, descargadas] = await Promise.all([listarRecibidos(), hojasRecibidas()]);
    this.recibidas = masRecientes(recibidos).flatMap(r => r.indice.registros);
    this.descargadas = descargadas;
  }

  private deOtros(nota: Nota) {
    return this.recibidas.filter(e => esSuHoja(e, nota));
  }

  /** La hoja donde se escribe esa nota en Las notas de este dispositivo. */
  de(nota: Nota): Escrita | undefined {
    for (const e of this.porId.values()) if (esSuHoja(e, nota)) return e;
  }

  conTinta(nota: Nota): boolean {
    // Una entrada enlazada comparte hoja con las demás: lo suyo son las páginas donde está su enlace.
    if (esEntradaEnlazada(nota)) {
      return [this.de(nota), ...this.deOtros(nota)].some(e => e && tieneTinta({ paginas: paginasDeLaNota(e, nota) }));
    }
    // La nota del cuaderno a mano solo se crea cuando ya hay tinta. Puede llegar antes que su hoja,
    // pero su id basta para saber que no está vacía.
    return tieneTinta(this.de(nota)) || this.deOtros(nota).some(tieneTinta) || nota.id === idNotaGeneral(nota.libroId);
  }

  /**
   * ¿Se fue a escribir junto a ella, aunque su tinta todavía no haya llegado? Quien vaya a mover o
   * quitar una entrada debe contar con eso: entre volver de Las notas y leer la hoja pasan segundos.
   */
  puedeTenerTinta(nota: Nota): boolean {
    return this.pedidas.has(nota.id) || this.conTinta(nota);
  }

  porCuaderno(cuadernoId: string) {
    return this.porId.get(cuadernoId);
  }

  paginas(nota: Nota): PaginaEscrita[] {
    const propia = this.de(nota);
    const vistas = new Set(propia?.paginas.map(p => p.paginaId));
    const visibles = (e: Escrita | EscritaPublicada) => paginasVisibles({ estado: e.estado, paginas: paginasDeLaNota(e, nota) });
    const paginas = propia ? visibles(propia) : [];
    // Una página ya vista no se repite, ni siquiera si aquí se borró: vale lo que dice la fuente más
    // cercana. Pasa al reinstalar MI lector, que deja en Drive lo que publicó la instalación anterior.
    for (const e of this.deOtros(nota)) {
      const nuevas = visibles(e).filter(p => !vistas.has(p.paginaId));
      // La marca es la de la imagen que hay aquí, para volver a dibujar cuando se descargue otra.
      paginas.push(...nuevas.map(p => ({ ...p, marca: this.descargadas.get(p.paginaId) ?? "" })));
      for (const p of e.paginas) vistas.add(p.paginaId);
    }
    return paginas;
  }

  /**
   * Lo escrito a mano de esa nota, y solo eso. De una entrada de cuaderno, lo que va debajo de su
   * etiqueta. De la nota del capítulo y del cuaderno del libro, lo que hay antes de la primera. Quien
   * quiera ver la hoja completa usa `paginas`.
   */
  tramos(nota: Nota): TramoEscrito[] {
    if (esEntradaEnlazada(nota)) {
      const propia = this.de(nota);
      const hojas = [...(propia ? [paginasVisibles(propia)] : []), ...this.deOtros(nota).map(e =>
        paginasVisibles(e).map(p => ({ ...p, marca: this.descargadas.get(p.paginaId) ?? "" })))];
      // La primera que la tenga: la de este dispositivo y, si no, la más reciente.
      const suya = hojas.find(paginas => paginas.some(p => p.enlaces?.some(l => l.enlaceId === nota.id)));
      return suya ? tramosDeEnlace(suya, nota.id) : [];
    }
    const paginas = this.paginas(nota);
    const compartida = nota.tipo === "nota_capitulo" || nota.id === idNotaGeneral(nota.libroId);
    return compartida && paginas.some(p => p.enlaces?.length) ? hastaLaEtiqueta(paginas) : paginas.map(hojaEntera);
  }

  /** Lo que conviene explicar junto a la hoja, si algo no está como siempre. */
  aviso(nota: Nota): string {
    // Los avisos de una hoja compartida van en su cuaderno. Aquí interesan si esta nota tiene algo en ella.
    if (esEntradaEnlazada(nota) && !this.conTinta(nota)) return "";
    const e = this.de(nota);
    if (e && this.faltan.has(e.cuadernoId)) return "Las notas ya no tiene esta hoja. Esta es la última copia.";
    if (e?.estado === "papelera") return "Esta hoja está en la papelera de Las notas. Toca el lápiz para recuperarla.";
    if (!e && this.deOtros(nota)[0]?.estado === "papelera") return "Esta hoja está en la papelera de Las notas.";
    return "";
  }

  async imagen(paginaId: string) {
    return await cargarHoja(paginaId) ?? cargarHojaRecibida(paginaId);
  }

  private huboEnlaces() {
    return [...this.porId.values()].some(e => e.paginas.some(p => p.enlaces?.length));
  }

  /** `conEnlace`: además debe saber poner un enlace en la hoja de un cuaderno. */
  async comprobar(conEnlace = false): Promise<EstadoLasNotas> {
    if (!this.puente) return "error";
    const estado = await this.puente.comprobar().catch(fallo);
    if (estado !== "lista" || !conEnlace) return estado;
    await this.lista;
    // Se pregunta cada vez: Las notas pudo cambiar de versión sin cerrar MI lector, y una que no los
    // admite abriría el cuaderno sin el enlace, como si todo hubiera ido bien.
    for (let intento = 0; ; intento++) {
      try {
        this.funciones = new Set((await this.puente.cuadernos()).funciones);
        return this.funciones.has(ENLACES) ? "lista" : "sin-enlaces";
      } catch (error) {
        if (!(error instanceof Ocupada)) return fallo(error);
        // Ocupada: vale lo último que se supo. Si alguna vez mostró un enlace, los admite. Si no,
        // no se puede asegurar que haga falta actualizarla, así que tampoco se pide.
        if (this.funciones.has(ENLACES) || this.huboEnlaces()) return "lista";
        if (intento >= 2) return "ocupada";
        await new Promise(r => setTimeout(r, this.espera / 3));
      }
    }
  }

  /** Abre la hoja de esa nota. `cita` y `enlaceTexto` van enteros y `enlaceLetra` siempre: aquí se sabe cuánto cabe y qué se entiende. La anota ANTES de salir: Android puede cerrar MI lector mientras se escribe. */
  async abrir(nota: Nota, { cita, enlaceTexto, enlaceLetra, ...etiquetas }: Pick<Peticion, "libro" | "nombre" | "cita" | "enlaceTexto" | "enlaceLetra">): Promise<EstadoLasNotas> {
    if (!this.puente) return "error";
    await this.lista;
    let e = this.de(nota);
    if (!e) {
      e = await crearEscrita(nota);
      await this.guardar(e);
    }
    const { tipo, cuadernoId, libroId, vista } = e;
    // Si otro dispositivo ya la mostró y aquí no está, Las notas pregunta antes de empezar una en
    // blanco. Así no aparecen dos hojas distintas para la misma nota sin que nadie se entere.
    const yaVista = vista || this.deOtros(nota).some(tieneTinta);
    // Una cita más larga de lo que admite no se rechaza: se corta y termina en «…».
    const enlace = esEntradaEnlazada(nota) ? {
      enlaceId: nota.id, enlaceTexto: etiqueta(enlaceTexto, this.funciones.has(CITA_COMPLETA) ? 2000 : 300, "Pasaje"),
      ...(enlaceLetra && this.funciones.has(LETRA_CITA) && { enlaceLetra }),
    } : {};
    // La franja de una nota suelta. Una versión anterior de Las notas la corta ella misma a 300 letras.
    const franja = etiqueta(cita, 1000, "") || undefined;
    // Va en cada petición: así también la reciben las carpetas creadas antes de que existiera.
    const portada = await cargarLibro(libroId).then(libro => libro?.portada)
      .catch(error => void console.warn("No se pudo leer la portada", error));
    this.pedidas.add(nota.id);
    return this.puente.abrir({ tipo, cuadernoId, libroId, yaVista, ...etiquetas, cita: franja, ...enlace, portada }).catch(fallo);
  }

  async recogerVuelta() {
    return this.puente?.recogerVuelta().catch(error => {
      console.error("No se pudo saber a qué nota se volvió", error);
      return undefined;
    });
  }

  /** Trae de Las notas lo que cambió. Si se pide mientras ya está leyendo, se vuelve a leer al final. */
  refrescar(): Promise<void> {
    if (!this.puente) return Promise.resolve();
    if (this.enCurso) {
      this.repetir = true;
      return this.enCurso;
    }
    return this.enCurso = this.leerConReintentos(this.puente).finally(() => { this.enCurso = undefined; });
  }

  private async leerConReintentos(puente: LasNotas) {
    await this.lista;
    for (let intento = 0; intento < REINTENTOS; intento++) {
      this.repetir = false;
      let ocupada = false;
      try {
        ocupada = await this.leer(puente);
      } catch (error) {
        ocupada = error instanceof Ocupada;
        // Sin Las notas se siguen viendo las copias. No es un fallo que haya que enseñar.
        if (!ocupada) console.warn("No se pudieron leer las hojas de Las notas", error);
      }
      if (ocupada) await new Promise(r => setTimeout(r, this.espera));
      else if (!this.repetir) return;
    }
  }

  /** Devuelve true si Las notas estaba ocupada con alguna hoja. */
  private async leer(puente: LasNotas): Promise<boolean> {
    const { cuadernos: leidos, funciones } = await puente.cuadernos();
    this.funciones = new Set(funciones);
    await this.reconocer(leidos);
    const presentes = new Set(leidos.map(c => c.cuadernoId));
    const faltan = [...this.porId.values()].filter(e => e.vista && !presentes.has(e.cuadernoId)).map(e => e.cuadernoId);
    let cambio = faltan.length !== this.faltan.size || faltan.some(id => !this.faltan.has(id));
    this.faltan = new Set(faltan);
    let ocupada = false;
    for (const leido of leidos) {
      const e = this.porId.get(leido.cuadernoId);
      if (!e || (e.vista && e.marca === leido.marca && e.estado === leido.estado && !this.faltaForma(e))) continue;
      try {
        ocupada = await this.copiar(puente, e, leido) || ocupada;
        cambio = true;
      } catch (error) {
        // Una hoja que no se deja leer no debe impedir que lleguen las demás.
        if (error instanceof Ocupada) ocupada = true;
        else console.warn("No se pudo copiar una hoja de Las notas", error);
      }
    }
    if (cambio) this.alCambiar();
    return ocupada;
  }

  // Lo leído antes de que existieran los cuadritos no dice la forma, y la marca del cuaderno no cambió:
  // sin esto no se volvería a mirar. Al releerlo, todos sus enlaces quedan con una, así que pasa una vez.
  private faltaForma(e: Escrita) {
    return this.funciones.has(ENLACE_CUADRO) && e.paginas.some(p => p.enlaces?.some(l => !l.forma));
  }

  // Si MI lector se reinstaló, Las notas todavía conoce sus hojas: se vuelven a unir a sus notas.
  private async reconocer(leidos: CuadernoLeido[]) {
    const nuevos = new Set(leidos.map(c => c.cuadernoId).filter(id => !this.porId.has(id)));
    if (!nuevos.size) return;
    for (const nota of await listarNotas()) {
      if (nota.tipo === "consulta") continue;
      const e = await crearEscrita(nota).catch(() => undefined);
      if (e && nuevos.delete(e.cuadernoId)) await this.guardar(e);
    }
    // La general no tiene por qué tener nota: su libro se lee en el propio id.
    for (const id of nuevos) {
      const libroId = /^milector-general-([0-9a-f]{64})$/.exec(id)?.[1];
      if (libroId) await this.guardar({ cuadernoId: id, tipo: "general", libroId, vista: false, estado: "activa", paginas: [] });
    }
  }

  private async copiar(puente: LasNotas, e: Escrita, leido: CuadernoLeido): Promise<boolean> {
    const antes = new Map(e.paginas.map(p => [p.paginaId, p]));
    const paginas: PaginaEscrita[] = [];
    const imagenes = new Map<string, Blob>();
    let completa = true, ocupada = false;
    const leidas = await puente.paginas(e.cuadernoId);
    // También en la hoja de un pasaje: allí se pudo copiar la etiqueta de un cuaderno.
    const enlaces = this.funciones.has(ENLACES) ? await this.leerEnlaces(puente, e.cuadernoId) : undefined;
    if (!enlaces && this.funciones.has(ENLACES)) completa = false;
    for (const leida of leidas) {
      const { paginaId, marca, estado } = leida;
      const anterior = antes.get(paginaId);
      antes.delete(paginaId);
      // Si no se pudieron leer, se conservan los que ya se conocían.
      const suyos = enlaces ? enlaces.get(paginaId) : anterior?.enlaces;
      // Un enlace ya se ve en la imagen, aunque todavía no se haya escrito nada a su lado.
      const escrita = leida.escrita || !!suyos?.length;
      const conSuyos = suyos?.length ? { enlaces: suyos } : {};
      if (escrita && anterior?.marca !== marca) {
        try {
          imagenes.set(paginaId, await puente.imagen(paginaId));
        } catch (error) {
          completa = false;
          if (error instanceof Ocupada) ocupada = true;
          else console.warn("No se pudo copiar una página", error);
          // Se conserva la imagen anterior con su marca, y así se sabe que falta la nueva. Una
          // página sin imagen todavía cuenta como tinta: su nota ya no está vacía.
          paginas.push(anterior ? { ...anterior, escrita: true, estado, ...conSuyos } : { paginaId, marca: "", escrita, estado, ...conSuyos });
          continue;
        }
      }
      paginas.push({ paginaId, marca, escrita, estado, ...conSuyos });
    }
    // Las que ya no aparecen se conservan al final. Solo la papelera significa que se borró.
    // Nadie dirá ya la forma de sus enlaces: son citas, como todo lo que no la dice. Si se quedaran sin
    // ella, este cuaderno se releería en cada vuelta.
    const conForma = !!enlaces && this.funciones.has(ENLACE_CUADRO);
    paginas.push(...[...antes.values()].filter(p => p.escrita).map(p =>
      conForma && p.enlaces ? { ...p, enlaces: p.enlaces.map(l => ({ ...l, forma: l.forma ?? "cita" as const })) } : p));
    // Sin la marca del cuaderno, la próxima lectura vuelve a intentarlo.
    const nueva: Escrita = { ...e, vista: true, estado: leido.estado, marca: completa ? leido.marca : undefined, paginas };
    // Primero la nota: si la app se cierra justo aquí, la próxima lectura repite las dos cosas.
    if (nueva.tipo === "general" && tieneTinta(nueva)) await this.asegurarGeneral(nueva.libroId);
    await this.guardar(nueva, imagenes);
    return ocupada;
  }

  /** Los enlaces de cada página, o nada si no se pudieron leer: no es motivo para quedarse sin las imágenes. */
  private async leerEnlaces(puente: LasNotas, cuadernoId: string) {
    try {
      const porPagina = new Map<string, EnlaceEscrito[]>();
      const conForma = this.funciones.has(ENLACE_CUADRO);
      for (const { paginaId, enlaceId, izquierda, arriba, ancho, alto, forma } of await puente.enlaces(cuadernoId)) {
        // Una forma que no se conoce es una cita, y se apunta: así no se vuelve a preguntar por ella.
        const enlace: EnlaceEscrito = {
          enlaceId, izquierda, arriba, ancho, alto, ...(conForma && { forma: forma === "cuadro" ? "cuadro" : "cita" }),
        };
        if (enlaceValido(enlace)) porPagina.set(paginaId, [...porPagina.get(paginaId) ?? [], enlace]);
      }
      return porPagina;
    } catch (error) {
      if (error instanceof Ocupada) throw error; // se vuelve a leer el cuaderno entero
      console.warn("No se pudieron leer los enlaces de un cuaderno", error);
    }
  }

  // El cuaderno a mano aparece como una entrada más del cuaderno, pero solo cuando ya tiene tinta:
  // abrirlo y no escribir no debe dejar una entrada en blanco en todos los dispositivos.
  private async asegurarGeneral(libroId: string) {
    const id = idNotaGeneral(libroId);
    const nota = await cargarNota(id);
    if (nota && !nota.borrado) return;
    await guardarNota(nota ? restaurarNota(editarNota(nota, { contenido: "" }))
      : crearEntradaCuaderno({ id, libroId, dispositivoId: await this.dispositivo }));
  }

  private async guardar(e: Escrita, imagenes?: Map<string, Blob>) {
    await guardarEscrita(e, imagenes);
    this.porId.set(e.cuadernoId, e);
  }
}

function fallo(error: unknown): EstadoLasNotas {
  console.error("Las notas no respondió", error);
  return "error";
}
