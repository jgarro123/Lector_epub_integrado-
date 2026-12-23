// El cajón y la espina comparten estas coordenadas. No dependen del tamaño de pantalla.
import { esEntradaEnlazada } from "./cuadernos";
import { estaVacia, type Ancla, type EstiloMarca, type Nota } from "./notas";

export interface CapituloLibro {
  etiqueta: string;
  fraccion: number;
  href: string;
}

interface Ficha {
  notaId: string;
  creadoEn: string;
  cita?: string;
  extracto?: string;
  tieneNota: boolean; // con texto o con tinta
  aMano: boolean;
  // La búsqueda incluye también lo que quedó fuera de los recortes.
  busqueda: string;
}

export interface MarcaMapa extends Ficha {
  tipo: Exclude<Nota["tipo"], "consulta" | "nota_libro">;
  fraccion: number;
  color?: string;
  estilo?: EstiloMarca;
  // Su nota está en un cuaderno: lo que dice allí, o "" si solo está escrita a mano.
  enCuaderno?: string;
}

export interface EntradaMapa extends Ficha {
  tipo: "nota_libro";
  deCapitulo?: string; // el título, si es del cuaderno de un capítulo
}

export interface CapituloMapa {
  etiqueta: string;
  desde: number;
  hasta: number;
  marcas: MarcaMapa[];
}

export interface Mapa {
  capitulos: CapituloMapa[];
  cuaderno: EntradaMapa[];
}

export type TipoFiltro = "subrayados" | "notas" | "marcadores" | "cuaderno";

export interface FiltrosMapa {
  tipos?: readonly TipoFiltro[];
  colores?: readonly string[];
  texto?: string;
}

export function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function sinMarkdown(texto: string) {
  return texto.replace(/^\s*(?:[-*] |#{1,6} )/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__|\*|_|`)(\S.*?)(?:\1)/g, "$2")
    .replace(/\s+/g, " ").trim();
}

export function recortar(texto: string, limite: number) {
  if (!texto) return undefined;
  if (texto.length <= limite) return texto;
  const letras = Array.from(texto);
  return letras.length > limite ? letras.slice(0, limite - 1).join("").trimEnd() + "…" : texto;
}

function reciente(a: Ficha, b: Ficha) {
  return b.creadoEn.localeCompare(a.creadoEn) || a.notaId.localeCompare(b.notaId);
}

export function construirMapa(
  notas: readonly Nota[], capitulos: readonly CapituloLibro[],
  libroId = notas.find(n => !n.borrado)?.libroId, conTinta: (nota: Nota) => boolean = () => false,
): Mapa {
  const orden = capitulos.filter(c => Number.isFinite(c.fraccion) && c.fraccion >= 0 && c.fraccion < 1)
    .sort((a, b) => a.fraccion - b.fraccion)
    .filter((c, i, todos) => !i || c.fraccion !== todos[i - 1].fraccion);
  // Portadas y prólogos sin entrada propia también pueden contener marcas.
  if (!orden.length || orden[0].fraccion > 0) orden.unshift({ etiqueta: "", fraccion: 0, href: "" });
  const grupos: CapituloMapa[] = orden.map(({ etiqueta, fraccion }, i) => ({
    etiqueta, desde: fraccion, hasta: orden[i + 1]?.fraccion ?? 1, marcas: [],
  }));
  const cuaderno: EntradaMapa[] = [];
  const enCuaderno = new Map<string, string>();
  for (const n of notas) {
    if (n.borrado || !esEntradaEnlazada(n) || estaVacia(n, conTinta(n))) continue;
    for (const id of n.enlaces) enCuaderno.set(id, enCuaderno.get(id) || sinMarkdown(n.contenido));
  }
  for (const nota of notas) {
    if (nota.libroId !== libroId || nota.borrado || nota.tipo === "consulta") continue;
    const contenido = sinMarkdown(nota.contenido);
    const cita = nota.ancla?.cita.replace(/\s+/g, " ").trim() ?? "";
    const aMano = conTinta(nota);
    const ficha: Ficha = {
      notaId: nota.id, creadoEn: nota.creadoEn, tieneNota: !estaVacia(nota, aMano), aMano,
      extracto: recortar(contenido, 80), cita: recortar(cita, 120),
      busqueda: normalizar(cita) + "\n" + normalizar(contenido),
    };
    if (nota.tipo === "nota_libro") {
      cuaderno.push({ ...ficha, tipo: nota.tipo, ...(nota.capituloCfi && { deCapitulo: nota.capitulo ?? "" }) });
      continue;
    }
    if (!nota.ancla || !Number.isFinite(nota.ancla.fraccion)) continue;
    const f = Math.max(0, Math.min(1, nota.ancla.fraccion));
    const grupo = grupos.find(c => f < c.hasta) ?? grupos[grupos.length - 1];
    const alli = enCuaderno.get(nota.id);
    grupo.marcas.push({
      ...ficha, ...(alli !== undefined && { enCuaderno: alli, tieneNota: true }), tipo: nota.tipo, color: nota.color, estilo: nota.estilo,
      fraccion: nota.tipo === "nota_capitulo" ? grupo.desde : f,
    });
  }
  for (const c of grupos) c.marcas.sort((a, b) => a.fraccion - b.fraccion);
  return { capitulos: grupos, cuaderno: cuaderno.sort(reciente) };
}

// Un subrayado comentado aparece tanto en Subrayados como en Notas. Un marcador
// sigue siendo Marcador al añadirle texto. El cuaderno no tiene posición ni color.
export function coincide(tipo: TipoFiltro, m: { tipo: Nota["tipo"]; tieneNota: boolean }) {
  switch (tipo) {
    case "subrayados": return m.tipo === "subrayado";
    case "notas": return m.tipo === "nota_margen" || m.tipo === "nota_capitulo" ||
      (m.tipo === "subrayado" && m.tieneNota);
    case "marcadores": return m.tipo === "marcador";
    case "cuaderno": return m.tipo === "nota_libro";
  }
}

export function filtrarMapa(mapa: Mapa, { tipos, colores, texto = "" }: FiltrosMapa): Mapa {
  const buscar = normalizar(texto);
  const paleta = new Set(colores?.map(c => c.toLowerCase()));
  const aceptar = (m: MarcaMapa | EntradaMapa) =>
    (!tipos?.length || tipos.some(t => coincide(t, m))) &&
    (!paleta.size || (m.tipo !== "nota_libro" && !!m.color && paleta.has(m.color.toLowerCase()))) &&
    (!buscar || m.busqueda.includes(buscar));
  return {
    capitulos: mapa.capitulos.map(c => ({ ...c, marcas: c.marcas.filter(aceptar) })),
    cuaderno: mapa.cuaderno.filter(aceptar),
  };
}

export function ordenarPorFecha(mapa: Mapa) {
  return [
    ...mapa.capitulos.flatMap(c => c.marcas.map(m => ({ ...m, capitulo: c.etiqueta }))),
    ...mapa.cuaderno.map(m => ({ ...m, capitulo: "Cuaderno" })),
  ].sort(reciente);
}

export function marcasDeRegla(mapa: Mapa) {
  return mapa.capitulos.flatMap(c => c.marcas.map(({ fraccion, tipo, tieneNota, color }) =>
    ({ fraccion, tipo, tieneNota, color })));
}

// Las versiones anteriores solo guardaban el inicio. También en una única página
// la longitud de la cita permite distinguir una palabra de un pasaje largo.
export function finDeTramo(ancla: Pick<Ancla, "fraccion" | "fraccionFin" | "cita">, caracteresDelLibro: number) {
  const longitud = caracteresDelLibro > 0 ? ancla.cita.length / caracteresDelLibro : 0;
  return Math.min(1, Math.max(ancla.fraccionFin ?? ancla.fraccion, ancla.fraccion + longitud));
}
