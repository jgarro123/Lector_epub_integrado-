// La lógica de la historia lectora: temporadas, pliegues del tiempo y nombres de los periodos.
import { describe, expect, it } from "vitest";
import { construirHistoria, deDia, deInstante, diaEntero, nombrar, pasoAlgo, periodoDe, periodosEntre, plegar, relatoDe, rotulo,
  senal, SIN_NOMBRE, vecino, type LibroLeido, type Temporada } from "./historia";
import type { DiaDeLectura } from "./modelo";
import type { Nota } from "./notas";

const AHORA = new Date(2026, 11, 24, 21, 30); // en la hora de quien ejecute la prueba
const libro = (libroId: string, extra: Partial<LibroLeido> = {}): LibroLeido =>
  ({ libroId, titulo: "Título " + libroId, autor: "Alguien", quitado: false, ...extra });
const leido = (libroId: string, dia: string, extra: Partial<DiaDeLectura> = {}): DiaDeLectura => ({
  libroId, dia, dispositivoId: "tablet", desdeFraccion: 0.4, hastaFraccion: 0.5, minutos: 20, actualizadoEn: dia + "T12:00:00.000Z", ...extra,
});
const nota = (id: string, libroId: string, cuando: Date) => ({ id, libroId, creadoEn: cuando.toISOString() }) as Nota;

function historia({ libros = [libro("a")], lecturas = [], notas = [], ahora = AHORA }: Partial<Parameters<typeof construirHistoria>[0]>) {
  return construirHistoria({ libros, lecturas, notas, ahora });
}
const resumen = (t: Temporada) => [diaEntero(t.desde), diaEntero(t.hasta - 1), t.origen, t.final];

describe("temporadas de lectura", () => {
  it("una pausa de 45 días sigue siendo la misma temporada; con un día más, es otra", () => {
    // Entre el 1 de enero y el 16 de febrero hay 45 días en blanco; hasta el 17, 46.
    for (const [dia, cuantas] of [["2026-02-16", 1], ["2026-02-17", 2]] as const) {
      const { temporadas } = historia({ lecturas: [leido("a", "2026-01-01"), leido("a", dia)] });
      expect(temporadas).toHaveLength(cuantas);
    }
    const [primera, segunda] = historia({ lecturas: [leido("a", "2026-01-01"), leido("a", "2026-02-17")] }).temporadas;
    expect(resumen(primera)).toEqual(["1 de enero de 2026", "1 de enero de 2026", "primera", "abierta"]);
    expect(segunda.origen).toBe("retomado");
    expect(senal(segunda)).toBe("Retomado");
    expect(senal(primera)).toBe("");
  });

  it("junta los días seguidos y conserva los huecos, también al cambiar de año", () => {
    const [t] = historia({ lecturas: ["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-04"].map(d => leido("a", d)) }).temporadas;
    expect(t.dias.map(([a, b]) => b - a)).toEqual([3, 1]);
    expect(resumen(t).slice(0, 2)).toEqual(["30 de diciembre de 2025", "4 de enero de 2026"]);
  });

  it("dos equipos el mismo día son un solo día", () => {
    const lecturas = [leido("a", "2026-12-20"), leido("a", "2026-12-20", { dispositivoId: "pc" }), leido("a", "2026-12-21", { dispositivoId: "pc" })];
    const { temporadas } = historia({ lecturas });
    expect(temporadas).toHaveLength(1);
    expect(temporadas[0].dias).toEqual([[deDia("2026-12-20"), deDia("2026-12-22")]]);
  });

  it("releer es volver al comienzo después de terminarlo; consultar el final, no", () => {
    const libros = [libro("a", { terminadoEn: "2026-03-10" })];
    const hasta = [leido("a", "2026-03-01"), leido("a", "2026-03-10", { hastaFraccion: 1 })];
    const consulta = historia({ libros, lecturas: [...hasta, leido("a", "2026-03-12", { desdeFraccion: 0.98 })] }).temporadas;
    expect(consulta).toHaveLength(1);
    expect(consulta[0].final).toBe("terminado");
    expect(relatoDe(consulta[0])).toContain("lo terminaste el 10 de marzo de 2026");
    const otraVez = historia({ libros, lecturas: [...hasta, leido("a", "2026-03-12", { desdeFraccion: 0 })] }).temporadas;
    expect(otraVez.map(t => [t.origen, t.final])).toEqual([["primera", "terminado"], ["releido", "abierta"]]);
    // Una posición que no se conocía no prueba que se volviera al principio.
    const sinSaber = historia({ libros, lecturas: [...hasta, leido("a", "2026-03-12", { desdeFraccion: 0, tramoDesconocido: true })] });
    expect(sinSaber.temporadas).toHaveLength(1);
  });

  it("lo reciente sigue abierto; lo dejado hace tres meses, solo se acaba; lo terminado sin fecha conocida, tampoco sigue", () => {
    const final = (dia: string, terminadoEn?: string) =>
      historia({ libros: [libro("a", { terminadoEn })], lecturas: [leido("a", dia)] }).temporadas[0].final;
    expect(final("2026-12-01")).toBe("leyendo");
    expect(final("2026-09-01")).toBe("abierta");
    expect(final("2026-12-01", "2026-12-20")).toBe("abierta");
  });

  it("los libros a la vez corren en pistas distintas y la pista se vuelve a usar", () => {
    const { temporadas } = historia({
      libros: ["a", "b", "c"].map(id => libro(id)),
      lecturas: [leido("a", "2026-10-01"), leido("a", "2026-10-20"), leido("b", "2026-10-10"), leido("b", "2026-10-25"), leido("c", "2026-10-23")],
    });
    expect(temporadas.map(t => [t.libro.libroId, t.pista])).toEqual([["a", 0], ["b", 1], ["c", 0]]);
  });
});

describe("las notas en el tiempo", () => {
  it("van en la hora local: la de las once y media de la noche es de ese día, aunque en UTC ya sea otro", () => {
    const noche = new Date(2026, 11, 20, 23, 30), madrugada = new Date(2026, 11, 21, 0, 10);
    const { puntos, temporadas } = historia({ notas: [nota("2", "a", madrugada), nota("1", "a", noche)] });
    expect(puntos.map(p => [p.nota.id, diaEntero(p.t)])).toEqual([["1", "20 de diciembre de 2026"], ["2", "21 de diciembre de 2026"]]);
    expect(puntos[0].t % 1).toBeCloseTo(23.5 / 24);
    // Un día en que se escribió cuenta, aunque no conste la lectura.
    expect(temporadas[0].dias).toEqual([[deDia("2026-12-20"), deDia("2026-12-22")]]);
  });

  it("cada una pertenece a la temporada en que se escribió", () => {
    const { puntos } = historia({ notas: [nota("vieja", "a", new Date(2025, 2, 3, 10)), nota("nueva", "a", new Date(2026, 5, 3, 10))] });
    expect(puntos.map(p => [p.nota.id, p.temporada.origen])).toEqual([["vieja", "primera"], ["nueva", "retomado"]]);
  });

  it("lo que otro equipo con el reloj adelantado fecha mañana, es de hoy", () => {
    const h = historia({ lecturas: [leido("a", "2026-12-26")], notas: [nota("1", "a", new Date(2026, 11, 26, 9))] });
    expect(h.temporadas[0].hasta).toBe(h.hoy);
    expect(diaEntero(h.puntos[0].t)).toBe("24 de diciembre de 2026");
  });
});

it("un libro del que no queda ficha ni recuerdo sale sin inventarle un nombre", () => {
  const { temporadas } = historia({ libros: [], lecturas: [leido("perdido", "2026-12-20")] });
  expect(temporadas[0].libro).toMatchObject({ titulo: "", autor: "", quitado: true });
  expect(relatoDe(temporadas[0])).toBe(SIN_NOMBRE + ": lo empezaste el 20 de diciembre de 2026.");
  const quitado = historia({ libros: [libro("a", { quitado: true })], lecturas: [leido("a", "2026-12-20")] }).temporadas[0];
  expect(relatoDe(quitado)).toBe("«Título a», de Alguien: lo empezaste el 20 de diciembre de 2026. Ya no está en tu biblioteca.");
});

it("sin nada leído, la historia es solo hoy", () => {
  const h = historia({ libros: [libro("a")] });
  expect(h.temporadas).toEqual([]);
  expect([h.hoy - h.desde, h.escala.total, h.escala.pliegues]).toEqual([1, 1, []]);
});

describe("el tiempo sin libros se pliega", () => {
  const tramo = (a: string, b: string) => ({ desde: deDia(a), hasta: deDia(b), dias: [[deDia(a), deDia(b)] as [number, number]] });
  const hoy = deDia("2026-12-25");
  const leyo = tramo("2026-12-11", "2026-12-25");

  it("dos semanas de lectura se ven de su tamaño, sin ningún pliegue", () => {
    const e = plegar([leyo], leyo.desde, hoy);
    expect(e.total).toBe(14);
    expect(e.pliegues).toEqual([]);
    expect(e.sitio(deDia("2026-12-13"))).toBe(2);
  });

  it("un año en blanco ocupa menos que las dos semanas leídas, y se marca", () => {
    const antes = tramo("2025-11-20", "2025-11-30");
    const e = plegar([antes, leyo], antes.desde, hoy);
    expect(e.pliegues).toEqual([{ desde: deDia("2025-11-30"), hasta: deDia("2026-12-11") }]);
    const hueco = e.sitio(leyo.desde) - e.sitio(antes.hasta);
    expect(hueco).toBeGreaterThan(1);
    expect(hueco).toBeLessThan(14);
    // Los días leídos no cambian de tamaño.
    expect(e.sitio(antes.hasta) - e.sitio(antes.desde)).toBeCloseTo(10);
    expect(e.total - e.sitio(leyo.desde)).toBeCloseTo(14);
  });

  it("un hueco más largo nunca ocupa menos", () => {
    const ocupa = (dias: number) => {
      const desde = hoy - 15 - dias;
      return plegar([{ desde, hasta: desde + 1, dias: [[desde, desde + 1]] }, leyo], desde, hoy).total;
    };
    const medidas = [1, 4, 6, 14, 16, 46, 100, 400, 3000].map(ocupa);
    expect(medidas).toEqual([...medidas].sort((a, b) => a - b));
  });

  it("la pausa de un libro que seguía abierto se encoge, pero no se marca", () => {
    const largo = { desde: hoy - 60, hasta: hoy, dias: [[hoy - 60, hoy - 58], [hoy - 10, hoy]] as [number, number][] };
    const e = plegar([largo], largo.desde, hoy);
    expect(e.total).toBeLessThan(60);
    expect(e.pliegues).toEqual([]);
  });

  it("del tiempo al sitio y de vuelta, siempre hacia delante", () => {
    const antes = tramo("2025-01-05", "2025-01-20");
    const e = plegar([antes, leyo], antes.desde, hoy);
    let previo = -1;
    for (let t = antes.desde; t <= hoy; t += 3.7) {
      const s = e.sitio(t);
      expect(s).toBeGreaterThan(previo);
      expect(e.momento(s)).toBeCloseTo(t);
      previo = s;
    }
  });
});

describe("años, meses y días", () => {
  it("un periodo llega hasta el siguiente, con febrero bisiesto y el cambio de año", () => {
    const febrero = periodoDe("mes", deDia("2028-02-10"));
    expect(febrero.hasta - febrero.desde).toBe(29);
    expect(periodosEntre("mes", deDia("2025-11-15"), deDia("2026-02-01")).map(p => nombrar(p.desde, p.hasta - 1)))
      .toEqual(["Noviembre de 2025", "Diciembre de 2025", "Enero de 2026"]);
    expect(periodosEntre("ano", deDia("2024-06-01"), deDia("2026-01-02"))).toHaveLength(3);
  });

  it("‹ y › saltan los meses vacíos y se detienen en las puntas", () => {
    const h = historia({ lecturas: [leido("a", "2025-03-10"), leido("a", "2026-01-31"), leido("a", "2026-02-01"), leido("a", "2026-12-20")] });
    const nombres: string[] = [];
    for (let p = vecino(h, periodoDe("mes", h.hoy - 1), -1); p; p = vecino(h, p, -1)) nombres.push(nombrar(p.desde, p.hasta - 1));
    expect(nombres).toEqual(["Febrero de 2026", "Enero de 2026", "Marzo de 2025"]);
    const marzo = periodoDe("mes", deDia("2025-03-10"));
    expect(diaEntero(vecino(h, marzo, 1)!.desde)).toBe("1 de enero de 2026");
    expect(vecino(h, periodoDe("mes", h.hoy - 1), 1)).toBeUndefined();
    expect(pasoAlgo(h, marzo)).toBe(true);
    expect(pasoAlgo(h, periodoDe("mes", deDia("2025-06-10")))).toBe(false);
  });

  it("los nombres dicen el año o el mes solo cuando cambian", () => {
    const mes = (dia: string) => periodoDe("mes", deDia(dia)), dia = (d: string) => periodoDe("dia", deDia(d));
    expect(rotulo(mes("2025-12-01"), undefined, false)).toBe("diciembre 2025");
    expect(rotulo(mes("2026-01-01"), deDia("2025-12-01"), true)).toBe("ene 2026");
    expect(rotulo(mes("2026-02-01"), deDia("2026-01-01"), false)).toBe("febrero");
    expect(rotulo(dia("2026-12-24"), undefined, false)).toBe("jue 24 dic");
    expect(rotulo(dia("2026-12-25"), deDia("2026-12-24"), true)).toBe("25");
    expect(rotulo(dia("2027-01-01"), deDia("2026-12-31"), true)).toBe("1 ene 2027");
  });

  it("lo que se está viendo tiene un nombre corto", () => {
    const n = (a: string, b: string) => nombrar(deDia(a), deDia(b));
    expect(n("2026-12-24", "2026-12-24")).toBe("Jueves, 24 de diciembre de 2026");
    expect(n("2026-12-11", "2026-12-20")).toBe("11 – 20 de diciembre de 2026");
    expect(n("2026-12-02", "2026-12-30")).toBe("Diciembre de 2026");
    expect(n("2026-03-02", "2026-05-30")).toBe("Marzo – mayo de 2026");
    expect(n("2026-01-05", "2026-12-20")).toBe("2026");
    expect(n("2024-01-05", "2026-12-20")).toBe("2024 – 2026");
  });

  it("el instante de una nota y su día coinciden en la hora de este equipo", () => {
    expect(deInstante(new Date(2026, 6, 1).toISOString())).toBe(deDia("2026-07-01"));
  });
});
