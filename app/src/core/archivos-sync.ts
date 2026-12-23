// Contrato de los JSON de la fase 3. El transporte de la fase 4 se encargará de
// listar, leer y escribir. Ninguna función de este archivo toca Drive ni IndexedDB.
import { SCHEMA_VERSION } from "./modelo";
import { rutas } from "./rutas";
import { combinarDatos, fichaCompartida, instante, jsonEstable, type Aporte, type DatosCompartidos } from "./sincronizacion";

type Tipo = keyof DatosCompartidos;
type Lote = {
  [K in Tipo]: { tipo: K; registros: DatosCompartidos[K] } & (K extends "notas" ? { libroId: string } : object)
}[Tipo];

export type ArchivoCompartido = Lote & {
  schemaVersion: number;
  dispositivoId: string; // quién escribe este archivo, no necesariamente el creador de cada nota
  escritoEn: string;
};

export interface Copia {
  ruta: string;
  archivo: ArchivoCompartido;
}

interface Referencia {
  id: string;
  name: string;
  modifiedTime?: string;
}

const identificador = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9_-]+$/.test(id);
const compartida = /^(?:(?:biblioteca|progreso|lecturas|paletas|dispositivos)|notas\/[a-zA-Z0-9_-]+)\/[a-zA-Z0-9_-]+\.json$/;

/** Se consulta el catálogo completo, también al reinstalar. El llamador guarda
 * modifiedTime por id solo después de aplicar con éxito el archivo descargado. */
export function descargasPendientes(inventario: readonly Referencia[], vistas: Readonly<Record<string, string>>) {
  return inventario.filter(f => compartida.test(f.name) && (!f.modifiedTime || vistas[f.id] !== f.modifiedTime));
}

function rutaDe(lote: Lote, dispositivo: string) {
  if (!identificador(dispositivo)) throw new Error("Dispositivo inválido");
  if (lote.tipo === "notas") {
    if (!identificador(lote.libroId)) throw new Error("Libro inválido");
    return rutas.notas(lote.libroId, dispositivo);
  }
  if (lote.tipo === "dispositivos") return rutas.dispositivo(dispositivo);
  return rutas[lote.tipo](dispositivo);
}

type Objeto = Record<string, unknown>;
const objeto = (v: unknown): v is Objeto => v !== null && typeof v === "object" && !Array.isArray(v);
const textos = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === "string");
const fraccion = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;
const fecha = (v: unknown) => typeof v === "string" && Number.isFinite(instante(v));
const tipos = ["biblioteca", "progreso", "notas", "lecturas", "paletas", "dispositivos"];
const tiposNota = ["subrayado", "nota_margen", "nota_capitulo", "nota_libro", "marcador", "consulta"];
const textoOpcional = (v: unknown) => v === undefined || typeof v === "string";
const color = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

export class VersionMasNueva extends Error {}

function registroValido(archivo: ArchivoCompartido, r: unknown): boolean {
  if (!objeto(r)) return false;
  if ((archivo.tipo === "notas" || archivo.tipo === "biblioteca") &&
      typeof r.schemaVersion === "number" && r.schemaVersion > SCHEMA_VERSION) {
    throw new VersionMasNueva("Registro incompatible con esta versión de MI lector.");
  }
  const propio = r.dispositivoId === archivo.dispositivoId;
  if (archivo.tipo === "dispositivos") {
    return propio && typeof r.nombre === "string" && typeof r.plataforma === "string" && fecha(r.ultimaVez);
  }
  if (!identificador(r.libroId)) return false;
  switch (archivo.tipo) {
    case "biblioteca":
      return typeof r.titulo === "string" && typeof r.autor === "string" && typeof r.nombreArchivo === "string" &&
        Number.isSafeInteger(r.tamano) && Number(r.tamano) >= 0 && fecha(r.anadidoEn) && r.schemaVersion === SCHEMA_VERSION &&
        (r.actualizadoEn === undefined || fecha(r.actualizadoEn)) && (r.borrado === undefined || typeof r.borrado === "boolean") &&
        textoOpcional(r.driveFileId) && textoOpcional(r.idioma) && !("portada" in r) && !("epub" in r);
    case "progreso":
      return propio && typeof r.cfi === "string" && textoOpcional(r.capitulo) && fecha(r.leidoEn) &&
        typeof r.porcentaje === "number" && r.porcentaje >= 0 && r.porcentaje <= 100;
    case "lecturas":
      return propio && typeof r.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.dia) && fecha(r.dia) &&
        (r.tramoDesconocido === undefined || typeof r.tramoDesconocido === "boolean") &&
        fraccion(r.desdeFraccion) && fraccion(r.hastaFraccion) && Number(r.desdeFraccion) <= Number(r.hastaFraccion) &&
        typeof r.minutos === "number" && Number.isFinite(r.minutos) && r.minutos >= 0 && fecha(r.actualizadoEn);
    case "paletas":
      return textos(r.colores) && r.colores.length > 0 && r.colores.every(color) && fecha(r.actualizadoEn);
    case "notas": {
      const a = r.ancla;
      return r.libroId === archivo.libroId && identificador(r.id) && identificador(r.dispositivoId) &&
        typeof r.version === "number" && (propio || r.version > 1) && (r.autor === "yo" || r.autor === "claude") &&
        typeof r.tipo === "string" && tiposNota.includes(r.tipo) && typeof r.contenido === "string" &&
        textos(r.etiquetas) && textos(r.enlaces) && textoOpcional(r.capitulo) && textoOpcional(r.respondeA) &&
        (r.color === undefined || color(r.color)) &&
        (r.estilo === undefined || r.estilo === "fondo" || r.estilo === "linea" || r.estilo === "ondulado") &&
        (r.consulta === undefined || (objeto(r.consulta) && typeof r.consulta.pregunta === "string" &&
          (r.consulta.estado === "pendiente" || r.consulta.estado === "respondida"))) &&
        r.schemaVersion === SCHEMA_VERSION && Number.isSafeInteger(r.version) && r.version > 0 &&
        typeof r.borrado === "boolean" && fecha(r.creadoEn) && fecha(r.actualizadoEn) &&
        textoOpcional(r.capituloCfi) &&
        // Una entrada del cuaderno puede no llevar a ningún pasaje.
        ((r.tipo === "nota_libro" && a === undefined) || (objeto(a) && typeof a.cfi === "string" && fraccion(a.fraccion) &&
          (a.fraccionFin === undefined || fraccion(a.fraccionFin)) &&
          typeof a.cita === "string" && typeof a.prefijo === "string" && typeof a.sufijo === "string" &&
          (a.continuaciones === undefined || textos(a.continuaciones))));
    }
  }
}

/** Rechazar el archivo completo evita convertir una lectura incompleta en una
 * sobrescritura. Una versión de esquema incompatible queda intacta en origen. */
export function leerCopia(ruta: string, datos: unknown): Copia {
  if (objeto(datos) && typeof datos.schemaVersion === "number" && datos.schemaVersion > SCHEMA_VERSION) {
    throw new VersionMasNueva("Formato de sincronización incompatible con esta versión.");
  }
  if (!objeto(datos) || datos.schemaVersion !== SCHEMA_VERSION || typeof datos.tipo !== "string" ||
      !tipos.includes(datos.tipo) || !identificador(datos.dispositivoId) ||
      !fecha(datos.escritoEn) || !Array.isArray(datos.registros)) throw new Error("Formato de sincronización incompatible");
  const archivo = datos as ArchivoCompartido;
  if (rutaDe(archivo, archivo.dispositivoId) !== ruta) throw new Error("La ruta no coincide con el archivo");
  if (!archivo.registros.every(r => registroValido(archivo, r))) {
    throw new Error("Registro de sincronización inválido en " + archivo.tipo + ".");
  }
  return { ruta, archivo };
}

function agrupar(cambios: Aporte): Lote[] {
  const lotes: Lote[] = [];
  if (cambios.biblioteca?.length) lotes.push({ tipo: "biblioteca", registros: cambios.biblioteca.map(fichaCompartida) });
  if (cambios.progreso?.length) lotes.push({ tipo: "progreso", registros: [...cambios.progreso] });
  if (cambios.lecturas?.length) lotes.push({ tipo: "lecturas", registros: [...cambios.lecturas] });
  if (cambios.paletas?.length) lotes.push({ tipo: "paletas", registros: [...cambios.paletas] });
  // La sesión de Google y los ajustes locales no forman parte de la ficha pública del equipo.
  if (cambios.dispositivos?.length) lotes.push({ tipo: "dispositivos", registros: cambios.dispositivos.map(
    ({ dispositivoId, nombre, plataforma, ultimaVez }) => ({ dispositivoId, nombre, plataforma, ultimaVez })) });
  const porLibro = new Map<string, DatosCompartidos["notas"]>();
  for (const nota of cambios.notas ?? []) {
    const { vistaEn: _local, ...n } = nota as typeof nota & { vistaEn?: string };
    if (!porLibro.has(n.libroId)) porLibro.set(n.libroId, []);
    porLibro.get(n.libroId)!.push(n);
  }
  for (const [libroId, registros] of porLibro) lotes.push({ tipo: "notas", libroId, registros });
  return lotes;
}

function aporte(lote: Lote): Aporte {
  return { [lote.tipo]: lote.registros };
}

type Registro = DatosCompartidos[Tipo][number];
function clave(tipo: Tipo, r: Registro) {
  if (tipo === "notas" && "id" in r) return r.id;
  if (tipo === "lecturas" && "dia" in r) return JSON.stringify([r.libroId, r.dia, r.dispositivoId]);
  if (tipo === "dispositivos" && "dispositivoId" in r) return r.dispositivoId;
  if ("libroId" in r) return r.libroId;
  throw new Error("Registro sin clave");
}

// Al editar desde una versión anterior, conservamos las extensiones que la
// versión nueva pudo añadir en el archivo, la ficha o el ancla de una nota.
function completar(registros: Registro[], anterior: ArchivoCompartido) {
  const previos = new Map(anterior.registros.map(r => [clave(anterior.tipo, r), r]));
  return registros.map(r => {
    const previo = previos.get(clave(anterior.tipo, r));
    if (!previo) return r;
    if (anterior.tipo === "lecturas" && "tramoDesconocido" in previo) {
      const { tramoDesconocido: _antes, ...otros } = previo;
      return { ...otros, ...r };
    }
    if (anterior.tipo === "progreso" && "capitulo" in previo) {
      // El CFI nuevo puede pertenecer a una parte sin título.
      const { capitulo: _anterior, ...otros } = previo;
      return { ...otros, ...r };
    }
    if (anterior.tipo === "biblioteca" && "anadidoEn" in previo) {
      // Una nueva alta local puede no tener los campos opcionales de la baja.
      const { borrado: _baja, actualizadoEn: _fecha, ...otros } = previo;
      return { ...otros, ...r };
    }
    if (anterior.tipo === "notas" && "version" in previo && "version" in r) {
      const { ancla, consulta, color: _color, estilo: _estilo, capitulo: _capitulo, respondeA: _respuesta, ...otros } = previo;
      const nota = { ...otros, ...r };
      if (ancla && r.ancla) {
        const { continuaciones: _anteriores, ...campos } = ancla;
        nota.ancla = { ...campos, ...r.ancla };
      }
      if (consulta && r.consulta) nota.consulta = { ...consulta, ...r.consulta };
      return nota;
    }
    return { ...previo, ...r };
  });
}

export interface EntradaSincronizacion {
  dispositivoId: string;
  escritoEn: string;
  // Copias vigentes, tanto las recién descargadas como las que no cambiaron.
  copias: readonly Copia[];
  recrear?: ReadonlySet<string>;
  bloqueadas?: ReadonlySet<string>;
  // Solo altas, ediciones y bajas hechas aquí. No reenviar el resultado combinado.
  pendientes: Omit<Aporte, "conflictos"> & { conflictos?: never };
}

/** Calcula la vista compartida y las escrituras del dispositivo. Repetir el
 * ciclo con las mismas copias no genera escrituras por un cambio de reloj. */
export function planificarSincronizacion(entrada: EntradaSincronizacion) {
  const { dispositivoId, escritoEn, pendientes } = entrada;
  if (!identificador(dispositivoId)) throw new Error("Dispositivo inválido");
  instante(escritoEn);
  const archivos = new Map<string, ArchivoCompartido[]>();
  for (const { ruta, archivo } of entrada.copias) {
    leerCopia(ruta, archivo);
    if (!archivos.has(ruta)) archivos.set(ruta, []);
    archivos.get(ruta)!.push(archivo);
  }

  const lotes = new Map(agrupar(pendientes).map(l => [rutaDe(l, dispositivoId), l]));
  // Una desaparición o un duplicado propio requiere escritura incluso sin cambios locales.
  for (const [ruta, grupo] of archivos) {
    if (grupo[0].dispositivoId !== dispositivoId || lotes.has(ruta)) continue;
    if (entrada.recrear?.has(ruta) || grupo.length > 1) {
      lotes.set(ruta, { ...grupo[0], registros: [] });
    }
  }
  const sinEscribir: Aporte[] = [];
  const subidas: Copia[] = [];
  const bloqueadas = new Set(entrada.bloqueadas);
  for (const [ruta, lote] of lotes) {
    if (bloqueadas.has(ruta)) continue;
    const grupo = archivos.get(ruta) ?? [];
    const nuevo = leerCopia(ruta, { ...lote, dispositivoId, escritoEn, schemaVersion: SCHEMA_VERSION }).archivo;
    const previos = grupo.map(aporte);
    // Los datos y las extensiones de la primera copia tienen prioridad en el
    // sobre. La versión y la fecha de cada registro deciden su contenido.
    const cabecera = Object.assign({}, ...[...grupo].reverse(), nuevo);
    let cambios = aporte(nuevo);
    if (grupo.length) {
      const anterior = { ...cabecera, registros: combinarDatos(...previos)[lote.tipo] };
      cambios = { [lote.tipo]: completar(nuevo.registros, anterior) };
    }
    const fusion = combinarDatos(...previos, cambios);
    if (fusion.conflictos.length) {
      bloqueadas.add(ruta);
      sinEscribir.push(cambios);
      continue;
    }
    const registros = fusion[lote.tipo];
    if (grupo.length === 1 && !entrada.recrear?.has(ruta) &&
        jsonEstable(grupo[0].registros) === jsonEstable(registros)) continue;
    const copia = leerCopia(ruta, { ...cabecera, registros });
    subidas.push(copia);
    archivos.set(ruta, [copia.archivo]);
  }
  // Los duplicados ajenos se combinan en la vista sin modificar el Drive del autor.
  const datos = combinarDatos(...Array.from(archivos.values()).flatMap(grupo => grupo.map(aporte)), ...sinEscribir);
  return { datos, subidas, bloqueadas: [...bloqueadas] };
}
