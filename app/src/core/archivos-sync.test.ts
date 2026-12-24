// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  borrarNota, crearEntradaCuaderno, crearMarcador, crearNotaCapitulo,
  crearSubrayado, editarNota, type Nota,
} from "./notas";
import {
  descargasPendientes, leerCopia, planificarSincronizacion, type Copia, type EntradaSincronizacion,
} from "./archivos-sync";
import { crearEntradaDeLugar, prepararEntrada } from "./cuadernos";
import { PALETA_INICIAL } from "./paleta";

const t1 = "2026-12-14T13:00:00.000Z";
const t2 = "2026-12-15T13:00:00.000Z";
const t3 = "2026-12-15T16:00:00.000Z";
const origen = { libroId: "uno", dispositivoId: "tablet", ahora: new Date(t1) };
const ancla = {
  cfi: "epubcfi(/6/2!/4)", continuaciones: ["epubcfi(/6/4!/2)"],
  fraccion: 0.3, cita: "pasaje entre capítulos", prefijo: "antes", sufijo: "después",
};
const nota = crearSubrayado({ ...origen, id: "a", ancla, color: "#112233", estilo: "ondulado" });
const marcador = crearMarcador({ ...origen, id: "b", ancla, capitulo: "I" });
const capitulo = crearNotaCapitulo({ ...origen, id: "c", ancla, capitulo: "II" });
const entrada = crearEntradaCuaderno({ ...origen, id: "d", libroId: "dos" });
const libro = {
  libroId: "uno", titulo: "A", autor: "B", nombreArchivo: "novela.epub",
  tamano: 100, anadidoEn: t1, driveFileId: "archivo", schemaVersion: 1,
};
const progreso = { libroId: "uno", dispositivoId: "tablet", cfi: ancla.cfi, porcentaje: 30, leidoEn: t1 };
const lectura = {
  libroId: "uno", dispositivoId: "tablet", dia: "2026-12-14",
  desdeFraccion: 0.1, hastaFraccion: 0.3, minutos: 23, actualizadoEn: t1,
};
const paleta = { libroId: "uno", colores: PALETA_INICIAL, actualizadoEn: t1 };
const equipo = { dispositivoId: "tablet", nombre: "Mi tablet", plataforma: "Android", ultimaVez: t1 };
const inicial = {
  biblioteca: [libro, { ...libro, libroId: "dos", driveFileId: "archivo2" }],
  notas: [nota, marcador, capitulo, entrada], progreso: [progreso],
  lecturas: [lectura], paletas: [paleta], dispositivos: [equipo],
};

function ciclo(dispositivoId: string, copias: Copia[], pendientes: EntradaSincronizacion["pendientes"] = {}, escritoEn = t2) {
  return planificarSincronizacion({ dispositivoId, escritoEn, copias, pendientes });
}

// El simulador solo conserva lo escrito, sin compartir objetos de memoria entre equipos.
function guardar(anteriores: Copia[], subidas: Copia[]) {
  const archivos = new Map(anteriores.map(c => [c.ruta, c]));
  for (const { ruta, archivo } of subidas) {
    archivos.set(ruta, leerCopia(ruta, JSON.parse(JSON.stringify(archivo))));
  }
  return [...archivos.values()];
}

describe("Ciclos completos sin red", () => {
  it("una tablet alimenta una instalación vacía sin provocar escrituras en el PC ni en un reintento", () => {
    const plan = ciclo("tablet", [], inicial, t1);
    expect(plan.subidas.map(c => c.ruta).sort()).toEqual([
      "biblioteca/tablet.json", "dispositivos/tablet.json", "lecturas/tablet.json",
      "notas/dos/tablet.json", "notas/uno/tablet.json", "paletas/tablet.json", "progreso/tablet.json",
    ]);
    const almacen = guardar([], plan.subidas);
    const pc = ciclo("pc", almacen);
    // Las fichas se ordenan por su huella, independientemente del orden de subida.
    expect(pc.datos).toEqual({ ...inicial, biblioteca: [inicial.biblioteca[1], libro], conflictos: [] });
    expect(pc.datos).toEqual(plan.datos);
    expect(pc.subidas).toEqual([]);
    expect(pc.bloqueadas).toEqual([]);
    expect(ciclo("tablet", almacen, inicial, t3).subidas).toEqual([]);
  });

  it("el PC edita una nota de la tablet y agrega otra sin sobrescribir el archivo de origen", () => {
    const tablet = ciclo("tablet", [], inicial, t1).subidas;
    const editada = editarNota(nota, { contenido: "idea", etiquetas: ["tema"], enlaces: ["d"] }, new Date(t2));
    const nueva = crearEntradaCuaderno({ ...origen, dispositivoId: "pc", id: "e" });
    const pc = ciclo("pc", tablet, { notas: [nueva, editada] });
    expect(pc.subidas.map(c => c.ruta)).toEqual(["notas/uno/pc.json"]);
    expect(pc.subidas[0].archivo.registros).toEqual([editada, nueva]);
    const alVolver = ciclo("tablet", guardar(tablet, pc.subidas));
    expect(alVolver.datos.notas).toEqual([editada, marcador, capitulo, entrada, nueva]);
    expect(alVolver.datos.notas[0].dispositivoId).toBe("tablet");
    expect(alVolver.subidas).toEqual([]);
    expect(alVolver.datos).toEqual(pc.datos);
  });

  it("una baja respeta las otras notas propias y viaja hasta el equipo que quedó desconectado", () => {
    const archivos = ciclo("tablet", [], inicial, t1).subidas;
    const baja = borrarNota(marcador, new Date(t2));
    const cambio = ciclo("tablet", archivos, { notas: [baja] });
    expect(cambio.subidas).toHaveLength(1);
    expect(cambio.subidas[0].archivo.registros).toEqual([nota, baja, capitulo]);
    const almacen = guardar(archivos, cambio.subidas);
    expect(ciclo("pc", almacen).datos.notas).toEqual([nota, baja, capitulo, entrada]);
    expect(ciclo("tablet", almacen, { notas: [marcador] }).subidas).toEqual([]);
  });

  it("recupera ambas ediciones sin conexión y converge al resolverlas desde otro equipo", () => {
    const archivos = ciclo("tablet", [], { notas: [nota] }, t1).subidas;
    const uno = editarNota(nota, { contenido: "PC" }, new Date(t2));
    const dos = editarNota(nota, { contenido: "tablet" }, new Date(t2));
    const a = ciclo("pc", archivos, { notas: [uno] });
    const b = ciclo("tablet", archivos, { notas: [dos] });
    const juntas = guardar(archivos, [...a.subidas, ...b.subidas]);
    const r = ciclo("tablet", juntas);
    expect(ciclo("pc", [...juntas].reverse()).datos).toEqual(r.datos);
    const [conflicto] = r.datos.conflictos;
    expect([conflicto.elegida, ...conflicto.alternativas]).toEqual(expect.arrayContaining([uno, dos]));
    const resuelta = editarNota(conflicto.elegida, { contenido: "PC y tablet" }, new Date(t3));
    const c = ciclo("movil", juntas, { notas: [resuelta] }, t3);
    expect(c.datos.conflictos).toEqual([]);
    expect(ciclo("pc", guardar(juntas, c.subidas)).datos.notas).toEqual([resuelta]);
  });

  it("bloquea solo el archivo que perdería un empate al escribir sobre el mismo dispositivo", () => {
    const uno = editarNota(nota, { contenido: "copia del equipo" }, new Date(t2));
    const dos = editarNota(nota, { contenido: "local" }, new Date(t3));
    const anteriores = ciclo("tablet", [], { notas: [uno] }).subidas;
    const r = ciclo("tablet", anteriores, { notas: [dos, entrada], progreso: [progreso] }, t3);
    expect(r.bloqueadas).toEqual(["notas/uno/tablet.json"]);
    expect(r.datos.conflictos).toEqual([{ elegida: dos, alternativas: [uno] }]);
    expect(r.subidas.map(c => c.ruta).sort()).toEqual(["notas/dos/tablet.json", "progreso/tablet.json"]);
  });

  it("incorpora la respuesta de Claude a la consulta y respeta la autoría al editarla", () => {
    const consulta: Nota = { ...nota, tipo: "consulta", consulta: { pregunta: "¿Quién?", estado: "pendiente" } };
    const archivos = ciclo("tablet", [], { notas: [consulta] }, t1).subidas;
    const respuesta: Nota = {
      ...crearEntradaCuaderno({ ...origen, dispositivoId: "claude", id: "respuesta" }),
      autor: "claude", contenido: "Una escritora", respondeA: consulta.id,
    };
    const respondida: Nota = {
      ...consulta, version: 2, actualizadoEn: t2, consulta: { pregunta: "¿Quién?", estado: "respondida" },
    };
    const claude = ciclo("claude", archivos, { notas: [respuesta, respondida] });
    expect(claude.subidas.map(c => c.ruta)).toEqual(["notas/uno/claude.json"]);
    const cambiada = editarNota(respuesta, { contenido: "Con mis palabras" }, new Date(t3));
    const movil = ciclo("movil", guardar(archivos, claude.subidas), { notas: [cambiada] }, t3);
    expect(movil.datos.notas).toEqual([respondida, cambiada]);
    expect(movil.datos.notas[1]).toMatchObject({ autor: "yo", dispositivoId: "claude", creadoEn: t1 });
    expect(movil.subidas.map(c => c.ruta)).toEqual(["notas/uno/movil.json"]);
  });
});

describe("Compatibilidad y límites de los archivos", () => {
  const ruta = "notas/uno/tablet.json";
  const archivo = {
    tipo: "notas", libroId: "uno", dispositivoId: "tablet", escritoEn: t1, schemaVersion: 1, registros: [nota],
  };

  it("al reinstalar pide todos los JSON conocidos y después solo los nuevos, cambiados o sin fecha", () => {
    const vistos = { id1: t1, id2: t1 };
    const antes = { id: "id1", name: ruta, modifiedTime: t1 };
    const cambio = { id: "id2", name: "biblioteca/pc.json", modifiedTime: t2 };
    const nuevo = { id: "id3", name: "notas/uno/claude.json", modifiedTime: t1 };
    const sinFecha = { id: "id4", name: "lecturas/pc.json" };
    const inventario = [antes, cambio, nuevo, sinFecha,
      { id: "id5", name: "prueba-fase0-tablet.json" }, { id: "id6", name: "../notas/uno/pc.json" },
      { id: "id7", name: "novela.epub" }, { id: "id8", name: "notas/pc.json" }];
    expect(descargasPendientes(inventario, {})).toEqual([antes, cambio, nuevo, sinFecha]);
    expect(descargasPendientes(inventario, vistos)).toEqual([cambio, nuevo, sinFecha]);
    expect(vistos).toEqual({ id1: t1, id2: t1 });
  });

  it("conserva fraccionFin en la versión 1 aunque otro dispositivo edite sin conocer el campo", () => {
    const rango = { ...nota, ancla: { ...ancla, fraccionFin: 0.65 } };
    const previa = leerCopia(ruta, { ...archivo, registros: [rango] });
    const antigua = editarNota(nota, { contenido: "Revisada desde la versión anterior" }, new Date(t2));
    const plan = ciclo("tablet", [previa], { notas: [antigua] });
    const guardadas = guardar([previa], plan.subidas);
    expect(ciclo("otro", guardadas).datos.notas).toMatchObject([
      { schemaVersion: 1, contenido: antigua.contenido, ancla: rango.ancla },
    ]);
  });

  it("respeta extensiones desconocidas del archivo, la nota y el ancla, incluso al reintentar", () => {
    const extendida = { ...nota, extra: { valor: 7 }, ancla: { ...ancla, paginaImpresa: 42 } };
    const previa = leerCopia(ruta, { ...archivo, ajusteFuturo: "a", registros: [extendida] });
    const cambio = editarNota(nota, { contenido: "revisión" }, new Date(t2));
    const plan = ciclo("tablet", [previa], { notas: [cambio] });
    expect(plan.subidas[0].archivo).toMatchObject({
      ajusteFuturo: "a", registros: [{ contenido: "revisión", extra: { valor: 7 }, ancla: { paginaImpresa: 42 } }],
    });
    const copias = guardar([previa], plan.subidas);
    expect(ciclo("otro", copias).datos).toEqual(plan.datos);
    const reintento = ciclo("tablet", copias, { notas: [cambio] }, t3);
    expect(reintento.subidas).toEqual([]);
    expect(reintento.bloqueadas).toEqual([]);
    expect(previa.archivo.registros).toEqual([extendida]);
  });

  // Las reglas que aceptan y completan un archivo de biblioteca son las mismas de la 0.9.2: esta tarea
  // no las tocó. Si alguien las endurece, estas dos pruebas avisan de que se rompe la compatibilidad.
  it("acepta los campos nuevos de la ficha sin subir la versión del formato", () => {
    const ficha = { ...libro, datos: { editorial: "E", paginas: { cuantas: 212, reales: true } },
      terminadoEn: "2026-12-14", marcaEn: t2, actualizadoEn: t2 };
    const pc = ciclo("pc", [], { biblioteca: [ficha] });
    expect(pc.subidas[0].archivo).toMatchObject({ schemaVersion: 1, registros: [ficha] });
    expect(ciclo("tablet", guardar([], pc.subidas)).datos.biblioteca).toEqual([ficha]);
    const sinMarca = { ...ficha, terminadoEn: null };
    expect(leerCopia("biblioteca/pc.json", { ...pc.subidas[0].archivo, registros: [sinMarca] }).archivo.registros).toEqual([sinMarca]);
  });

  it("guardar una ficha que no trae los campos nuevos no los borra del archivo", () => {
    const datos = { editorial: "E" };
    const antes = ciclo("tablet", [], { biblioteca: [{ ...libro, datos, terminadoEn: "2026-12-14", marcaEn: t1 }] }, t1).subidas;
    const plan = ciclo("tablet", antes, { biblioteca: [{ ...libro, anadidoEn: t2 }] });
    expect(plan.subidas[0].archivo.registros).toEqual([{ ...libro, anadidoEn: t2, datos, terminadoEn: "2026-12-14", marcaEn: t1 }]);
    // Y quitar la marca tampoco la deja volver desde la copia anterior.
    const quitada = ciclo("tablet", antes, { biblioteca: [{ ...libro, terminadoEn: null, marcaEn: t2, actualizadoEn: t2 }] });
    expect(quitada.subidas[0].archivo.registros).toMatchObject([{ terminadoEn: null, marcaEn: t2, datos }]);
  });

  it("una lectura sin capítulo no recibe el título de la página anterior", () => {
    const archivos = ciclo("tablet", [], { progreso: [{ ...progreso, capitulo: "I" }] }, t1).subidas;
    const nuevo = { ...progreso, cfi: "otro", leidoEn: t2 };
    const plan = ciclo("tablet", archivos, { progreso: [nuevo] });
    expect(plan.subidas[0].archivo.registros).toEqual([nuevo]);
    expect(plan.datos.progreso).toEqual([nuevo]);
  });

  it("al volver a añadir un libro no arrastra una baja vieja ni pierde el vínculo del EPUB", () => {
    const baja = { ...libro, borrado: true, actualizadoEn: t2 };
    const antes = ciclo("tablet", [], { biblioteca: [baja] }).subidas;
    const { driveFileId: _id, ...local } = libro;
    const alta = ciclo("tablet", antes, { biblioteca: [{ ...local, anadidoEn: t3 }] }, t3);
    expect(alta.datos.biblioteca).toEqual([{ ...libro, anadidoEn: t3 }]);
    expect(alta.subidas[0].archivo.registros).toEqual(alta.datos.biblioteca);
  });

  it("conserva los datos previos si una posición ajena se mezcla por error con una local más reciente", () => {
    const anterior = ciclo("tablet", [], { progreso: [progreso] }, t1).subidas;
    const copia = structuredClone(anterior);
    const ajena = { ...progreso, dispositivoId: "pc" };
    expect(() => ciclo("tablet", anterior, { progreso: [ajena, { ...progreso, leidoEn: t2 }] })).toThrow(/Registro/);
    expect(anterior).toEqual(copia);
  });

  it("excluye binarios, estado local, ajustes y sesión de los JSON de salida", () => {
    const local = {
      biblioteca: [{ ...libro, portada: new Blob(), epub: new Blob() }],
      dispositivos: [{ ...equipo, sesion: "privada", ajustes: "locales" }],
      notas: [{ ...nota, vistaEn: t2 }], datos: { sesion: "privada" },
    };
    const plan = ciclo("tablet", [], local);
    expect(plan.datos.biblioteca).toEqual([libro]);
    expect(plan.datos.dispositivos).toEqual([equipo]);
    expect(plan.datos.notas).toEqual([nota]);
    expect(JSON.stringify(plan.subidas)).not.toMatch(/"portada"|"epub"|vistaEn|sesion|ajustes|privada/);
  });

  it("admite copias idénticas y combina archivos ajenos diferentes sin escribir en esa ruta", () => {
    const a = leerCopia(ruta, archivo);
    const b = leerCopia(ruta, { ...archivo, registros: [marcador] });
    expect(ciclo("pc", [a, a]).datos.notas).toEqual([nota]);
    const plan = ciclo("pc", [a, b]);
    expect(plan.datos.notas).toEqual([nota, marcador]);
    expect(plan.subidas).toEqual([]);
    expect(ciclo("pc", [b, a]).datos).toEqual(plan.datos);
  });

  it("combina duplicados propios incluso sin cambios y no sobrescribe una ruta bloqueada", () => {
    const a = leerCopia(ruta, archivo);
    const b = leerCopia(ruta, { ...archivo, registros: [marcador] });
    const plan = ciclo("tablet", [a, b]);
    expect(plan.subidas).toHaveLength(1);
    expect(plan.subidas[0].archivo.registros).toEqual([nota, marcador]);
    const bloqueada = planificarSincronizacion({ dispositivoId: "tablet", escritoEn: t2, copias: [a, b],
      pendientes: { notas: [capitulo] }, bloqueadas: new Set([ruta]) });
    expect(bloqueada.subidas).toEqual([]);
    expect(bloqueada.bloqueadas).toEqual([ruta]);
  });

  it.each([null, {}, { ...archivo, schemaVersion: 2 }, { ...archivo, tipo: "inventado" },
    { ...archivo, registros: null }, { ...archivo, dispositivoId: "../pc" }, { ...archivo, escritoEn: "ayer" }])(
    "rechaza un sobre incompatible antes de mezclarlo (%#)", datos => {
      expect(() => leerCopia(ruta, datos)).toThrow();
    });

  it("comprueba que la ruta corresponde al escritor y al libro", () => {
    expect(() => leerCopia("notas/uno/pc.json", archivo)).toThrow(/ruta/);
    expect(() => leerCopia("notas/dos/tablet.json", archivo)).toThrow(/ruta/);
  });

  it.each([{ libroId: "dos" }, { dispositivoId: "pc" }, { version: 0 }, { id: "" }, { tipo: "inventado" },
    { ancla: { ...ancla, fraccionFin: -1 } }, { ancla: { ...ancla, fraccion: 2 } }, { ancla: { ...ancla, continuaciones: [2] } }, { etiquetas: [1] },
    { schemaVersion: 2 }, { estilo: "otro" }, { borrado: "sí" }])(
    "un registro inválido impide sobrescribir todo el archivo (%#)", cambio => {
      expect(() => leerCopia(ruta, { ...archivo, registros: [marcador, { ...nota, ...cambio }] })).toThrow(/Registro/);
    });

  it.each([{ progreso: [progreso] }, { dispositivos: [equipo] }, { notas: [nota] }, { lecturas: [lectura] }])(
    "el PC no puede presentar los datos sin editar de la tablet como propios (%#)", pendientes => {
      expect(() => ciclo("pc", [], pendientes)).toThrow(/Registro/);
    });

  it.each([{ progreso: [{ ...progreso, porcentaje: 101 }] }, { lecturas: [{ ...lectura, minutos: -1 }] },
    { lecturas: [{ ...lectura, dia: "2026-02-30" }] }, { lecturas: [{ ...lectura, hastaFraccion: 0 }] },
    { paletas: [{ ...paleta, colores: ["rojo"] }] }, { biblioteca: [{ ...libro, tamano: -1 }] }])(
    "rechaza valores fuera del modelo (%#)", pendientes => {
      expect(() => ciclo("tablet", [], pendientes)).toThrow();
    });
});

describe("entradas de cuaderno con enlace", () => {
  const enlazada = (cuaderno: "capitulo" | "libro") => prepararEntrada([nota],
    { pasaje: nota, cuaderno, capitulo: { cfi: "epubcfi(/6/2)", etiqueta: "I" } }, "Una idea", { dispositivoId: "tablet", ahora: new Date(t1) });

  // Las reglas de la 0.9.2 para una nota_libro, copiadas aquí a propósito: es la app que ya está instalada
  // en los demás dispositivos, y si rechazara una sola entrada dejaría de leer todas las notas del libro.
  function valida092(r: Record<string, unknown>) {
    const id = (v: unknown) => typeof v === "string" && /^[a-zA-Z0-9_-]+$/.test(v);
    const textos = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === "string");
    const opcional = (v: unknown) => v === undefined || typeof v === "string";
    return id(r.id) && id(r.libroId) && id(r.dispositivoId) && ["yo", "claude"].includes(r.autor as string) &&
      ["subrayado", "nota_margen", "nota_capitulo", "nota_libro", "marcador", "consulta"].includes(r.tipo as string) &&
      typeof r.contenido === "string" && textos(r.etiquetas) && textos(r.enlaces) && opcional(r.capitulo) && opcional(r.respondeA) &&
      r.color === undefined && r.estilo === undefined && r.consulta === undefined && r.schemaVersion === 1 &&
      Number.isSafeInteger(r.version) && Number(r.version) > 0 && typeof r.borrado === "boolean" && r.tipo === "nota_libro";
  }

  it("la versión instalada las acepta y esta conserva sus enlaces", () => {
    const deLugar = crearEntradaDeLugar({ ...origen, id: "lugar", lugar: { cfi: "epubcfi(/6/2)", fraccion: 0.1 }, capitulo: "I" });
    const entradas = [enlazada("capitulo"), enlazada("libro"), deLugar];
    const { subidas } = ciclo("tablet", [], { notas: [nota, ...entradas] }, t1);
    const enDrive = JSON.parse(JSON.stringify(subidas[0].archivo.registros)) as Record<string, unknown>[];
    expect(enDrive.filter(r => r.tipo === "nota_libro").map(valida092)).toEqual([true, true, true]);
    const pc = ciclo("pc", guardar([], subidas));
    for (const e of entradas) expect(pc.datos.notas).toContainEqual(e);
  });

  it("si la versión instalada edita su texto, no se pierden el pasaje ni el capítulo", () => {
    const entrada = enlazada("capitulo");
    const tablet = guardar([], ciclo("tablet", [], { notas: [nota, entrada] }, t1).subidas);
    // La 0.9.2 guarda la nota entera, con los campos que no conoce.
    const editada = editarNota(entrada, { contenido: "Corregida" }, new Date(t2));
    const todo = guardar(tablet, ciclo("pc", tablet, { notas: [editada] }).subidas);
    expect(ciclo("tablet", todo, {}, t3).datos.notas).toContainEqual(editada);
  });

  it("rechaza un lugar roto, pero no la entrada sin lugar de siempre", () => {
    const { subidas } = ciclo("tablet", [], { notas: [enlazada("capitulo")] }, t1);
    const con = (cambios: object) => ({ ...subidas[0].archivo, registros: [{ ...subidas[0].archivo.registros[0], ...cambios }] });
    expect(() => leerCopia(subidas[0].ruta, con({ ancla: { cfi: 3 } }))).toThrow("inválido");
    expect(() => leerCopia(subidas[0].ruta, con({ capituloCfi: 3 }))).toThrow("inválido");
    expect(() => leerCopia(subidas[0].ruta, con({ ancla: undefined, capituloCfi: undefined, enlaces: [] }))).not.toThrow();
  });
});
