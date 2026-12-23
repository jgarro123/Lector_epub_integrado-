// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { DiaDeLectura, Libro, Progreso } from "./modelo";
import { borrarNota, crearNotaMargen, crearSubrayado, editarNota, notasDelLibro } from "./notas";
import { combinarDatos } from "./sincronizacion";

const ayer = "2026-12-14T11:00:00.000Z";
const hoy = "2026-12-15T11:00:00.000Z";
const base = { libroId: "uno", dispositivoId: "tablet", ahora: new Date(ayer) };
const ancla = { cfi: "epubcfi(/6/2!/4)", fraccion: 0.2, cita: "inicio", prefijo: "", sufijo: " y fin" };
const marca = crearSubrayado({ ...base, id: "a", ancla, color: "#ffccaa" });
const margen = crearNotaMargen({ ...base, id: "b", ancla });
const editar = (contenido: string, fecha = hoy) => editarNota(marca, { contenido }, new Date(fecha));

describe("Combinar notas", () => {
  it("conserva dos notas distintas sobre el mismo pasaje y no duplica una copia repetida", () => {
    const otra = Object.fromEntries(Object.entries(marca).reverse()) as typeof marca;
    const r = combinarDatos({ notas: [margen, marca] }, { notas: [otra] });
    expect(r.notas).toEqual([marca, margen]);
    expect(r.conflictos).toEqual([]);
  });

  it("elige la versión superior aunque su reloj esté atrasado y conserva la creación", () => {
    const v2 = editar("dos");
    const v3 = editarNota(v2, { contenido: "tres" }, new Date(ayer));
    const r = combinarDatos({ notas: [v3] }, { notas: [marca, v2] });
    expect(r.notas).toEqual([v3]);
    expect(r.notas[0].creadoEn).toBe(ayer);
    expect(r.conflictos).toEqual([]);
  });

  it("una copia vieja que vuelve a conectarse no resucita lo borrado", () => {
    const baja = borrarNota(marca, new Date(hoy));
    const r = combinarDatos({ notas: [baja] }, { notas: [marca, margen] });
    expect(r.notas).toEqual([baja, margen]);
    expect(notasDelLibro(r.notas, marca.libroId)).toEqual([margen]);
  });

  it("ante edición y borrado de igual versión muestra la baja y entrega la edición en el conflicto", () => {
    const baja = borrarNota(marca, new Date(ayer));
    const edicion = editar("anotación posterior");
    const r = combinarDatos({ notas: [edicion, baja] });
    expect(r.notas).toEqual([baja]);
    expect(r.conflictos).toEqual([{ elegida: baja, alternativas: [edicion] }]);
  });

  it("una versión superior resuelve las alternativas de las ediciones simultáneas", () => {
    const uno = editar("PC", ayer);
    const dos = editar("tablet");
    const r = combinarDatos({ notas: [uno, dos] });
    expect(r.conflictos).toEqual([{ elegida: dos, alternativas: [uno] }]);
    const tres = editarNota(dos, { contenido: "PC y tablet" }, new Date(hoy));
    const resuelto = combinarDatos(r, { notas: [tres] });
    expect(resuelto.notas).toEqual([tres]);
    expect(resuelto.conflictos).toEqual([]);
  });

  it("converge por lotes, en cualquier orden y tras repetir la misma descarga", () => {
    const a = { notas: [editar("a"), margen] };
    const b = { notas: [editar("b")] };
    const c = { notas: [editar("c"), marca] };
    const total = combinarDatos(a, b, c);
    expect(total.conflictos[0].alternativas).toHaveLength(2);
    for (const [x, y, z] of [[a,b,c], [a,c,b], [b,a,c], [b,c,a], [c,a,b], [c,b,a]]) {
      expect(combinarDatos(x, y, z)).toEqual(total);
      expect(combinarDatos(combinarDatos(x, y), z)).toEqual(total);
    }
    expect(combinarDatos(total, total)).toEqual(total);
  });

  it.each([{ creadoEn: hoy }, { libroId: "otro" }, { dispositivoId: "pc" }])(
    "rechaza cambios en la identidad original de una nota %o", cambios => {
      expect(() => combinarDatos({ notas: [marca, { ...editar("cambio"), ...cambios }] })).toThrow(/origen/);
    });

  it.each([0, -1, 1.5, NaN])("rechaza la versión inválida %s", version => {
    expect(() => combinarDatos({ notas: [{ ...marca, version }] })).toThrow(/Versión/);
  });

  it("editar el resultado no altera las notas de entrada ni sus campos anidados", () => {
    const r = combinarDatos({ notas: [marca] });
    r.notas[0].etiquetas.push("revisar");
    r.notas[0].ancla!.cita = "otra";
    expect(marca.etiquetas).toEqual([]);
    expect(marca.ancla?.cita).toBe("inicio");
  });
});

const libro: Libro = {
  libroId: "uno", titulo: "Libro", autor: "A", nombreArchivo: "libro.epub",
  tamano: 10, portada: new Blob(["miniatura"]), anadidoEn: ayer, schemaVersion: 1,
};
const pc: Progreso = {
  libroId: "uno", dispositivoId: "pc", cfi: "p90", porcentaje: 90, leidoEn: hoy,
};
const dia: DiaDeLectura = {
  libroId: "uno", dia: "2026-12-14", dispositivoId: "pc", desdeFraccion: 0.1,
  hastaFraccion: 0.2, minutos: 10, actualizadoEn: ayer,
};

describe("Biblioteca, progreso y registro de lectura", () => {
  it("une por huella, conserva la referencia remota y deja la portada en el dispositivo", () => {
    const remoto = { ...libro, driveFileId: "en-drive" };
    const renombrado = { ...libro, nombreArchivo: "copia.epub", anadidoEn: hoy };
    const otro = { ...libro, libroId: "dos" };
    const r = combinarDatos({ biblioteca: [remoto, otro] }, { biblioteca: [renombrado] });
    expect(r.biblioteca.map(l => l.libroId)).toEqual(["dos", "uno"]);
    expect(r.biblioteca[1].driveFileId).toBe("en-drive");
    expect(r.biblioteca[1]).not.toHaveProperty("portada");
    expect(libro.portada).toBeInstanceOf(Blob);
  });

  it("la ficha más reciente gana, pero recupera de las demás los datos del EPUB y la marca de terminado", () => {
    const datos = { editorial: "E", paginas: { cuantas: 3, reales: false } };
    const completa = { ...libro, datos, terminadoEn: "2026-12-13", marcaEn: ayer, actualizadoEn: ayer };
    const ciega = { ...libro, nombreArchivo: "otra.epub", anadidoEn: hoy }; // la 0.9.2 volvió a añadirlo
    const r = combinarDatos({ biblioteca: [completa] }, { biblioteca: [ciega] });
    expect(r.biblioteca).toMatchObject([{ nombreArchivo: "otra.epub", datos, terminadoEn: "2026-12-13", marcaEn: ayer }]);
    expect(combinarDatos({ biblioteca: [ciega] }, { biblioteca: [completa] })).toEqual(r);
    expect(combinarDatos(r, { biblioteca: [completa] })).toEqual(r);
  });

  it("quitar la marca de terminado después de ponerla vale en todos los dispositivos", () => {
    const puesta = { ...libro, terminadoEn: "2026-12-13", marcaEn: ayer, actualizadoEn: ayer };
    const quitada = { ...libro, terminadoEn: null, marcaEn: hoy, actualizadoEn: hoy };
    const r = combinarDatos({ biblioteca: [quitada] }, { biblioteca: [puesta] });
    expect(r.biblioteca[0].terminadoEn).toBeNull();
    expect(combinarDatos({ biblioteca: [puesta] }, { biblioteca: [quitada] })).toEqual(r);
  });

  it("una marca con la fecha estropeada se ignora y no detiene la sincronización", () => {
    const r = combinarDatos({ biblioteca: [{ ...libro, driveFileId: "x", marcaEn: "ayer", terminadoEn: "2026-12-13" }] },
      { biblioteca: [{ ...libro, marcaEn: ayer, terminadoEn: null }] });
    expect(r.biblioteca[0]).toMatchObject({ marcaEn: ayer, terminadoEn: null });
  });

  it("la baja de una ficha no elimina su registro de lectura ni sus notas", () => {
    const baja = { ...libro, borrado: true, actualizadoEn: hoy };
    const r = combinarDatos({ biblioteca: [baja] }, { biblioteca: [libro], lecturas: [dia], notas: [marca] });
    expect(r.biblioteca[0].borrado).toBe(true);
    expect(r.lecturas).toEqual([dia]);
    expect(r.notas).toEqual([marca]);
  });

  it("reanuda en la última lectura real aunque se haya retrocedido y la hora use otra zona", () => {
    const tablet = { ...pc, dispositivoId: "tablet", cfi: "p12", porcentaje: 12, leidoEn: "2026-12-15T06:01:00-05:00" };
    const otro = { ...pc, libroId: "dos" };
    expect(combinarDatos({ progreso: [tablet] }, { progreso: [pc, otro] }).progreso).toEqual([otro, tablet]);
  });

  it("desempata la misma hora de lectura sin depender de qué dispositivo llegó primero", () => {
    const a = { progreso: [pc] };
    const b = { progreso: [{ ...pc, dispositivoId: "tablet", porcentaje: 2 }] };
    expect(combinarDatos(a, b)).toEqual(combinarDatos(b, a));
  });

  it.each(["ayer", "2026-12-15T11:00:00", "2026-02-30T10:00:00Z"])("rechaza la fecha ambigua o inválida %s", leidoEn => {
    expect(() => combinarDatos({ progreso: [{ ...pc, leidoEn }] })).toThrow(/Fecha/);
  });

  it("mantiene un acumulado por libro, día local y dispositivo al repetir la descarga", () => {
    const final = { ...dia, minutos: 22, actualizadoEn: hoy };
    const tablet = { ...dia, dispositivoId: "tablet" };
    const otroDia = { ...dia, dia: "2026-12-15" };
    const otroLibro = { ...dia, libroId: "dos" };
    const r = combinarDatos({ lecturas: [final, tablet, otroDia, otroLibro] }, { lecturas: [dia, final] });
    expect(r.lecturas).toHaveLength(4);
    expect(r.lecturas).toEqual(expect.arrayContaining([final, tablet, otroDia, otroLibro]));
    expect(combinarDatos(r, r)).toEqual(r);
  });

  it("respeta el orden de los colores de la última paleta y el último nombre de cada equipo", () => {
    const paleta = { libroId: "uno", colores: ["#112233", "#aabb00"], actualizadoEn: ayer };
    const reciente = { ...paleta, actualizadoEn: hoy, colores: [...paleta.colores].reverse() };
    const equipo = { dispositivoId: "pc", nombre: "Casa", plataforma: "Windows", ultimaVez: ayer };
    const nuevo = { ...equipo, nombre: "Oficina", ultimaVez: hoy };
    const r = combinarDatos({ paletas: [reciente], dispositivos: [nuevo] }, { paletas: [paleta], dispositivos: [equipo] });
    expect(r.paletas).toEqual([reciente]);
    expect(r.dispositivos).toEqual([nuevo]);
  });
});
