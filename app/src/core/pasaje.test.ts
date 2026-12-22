import { describe, expect, it } from "vitest";
import { buscarPasaje, esSeguro, prepararSeccion, ubicar, type Trozo } from "./pasaje";

// Textos escritos para estas pruebas: el repositorio es público y no lleva libros de nadie.
const parrafos = [
  "La mañana en que cerraron el molino, Berta contó los sacos dos veces y no dijo nada.",
  "Después subió al altillo, donde el viento movía las cuerdas, y encontró la carta debajo de una teja rota.",
  "«¿Quién la habrá escondido aquí?», pensó. Nadie en el pueblo sabía leer con tanta prisa como ella.",
  "Al volver, su hermano afilaba las herramientas junto al pozo y silbaba una canción antigua.",
  "Hubo un silencio largo entre los dos.",
  "Nunca había visto el río tan bajo, con las piedras blancas al aire y los juncos doblados por el polvo.",
];
const otros = [
  "El inventario de la ferretería ocupaba tres cuadernos y una caja de zapatos llena de recibos.",
  "Al caer la tarde, el dependiente bajaba la persiana hasta la mitad y barría la acera.",
  "Hubo un silencio largo entre los dos.",
];
const libro = [parrafos, otros].map(ps => ps.map((texto): Trozo => ({ texto, corta: true })));
const secciones = libro.map(prepararSeccion);

/** El texto real del pasaje encontrado, tal como quedaría subrayado. */
function texto(h: { seccion: number; desde: number; hasta: number }) {
  const trozos = libro[h.seccion];
  const { inicio, fin } = ubicar(trozos, h.desde, h.hasta)!;
  if (inicio.trozo === fin.trozo) return trozos[inicio.trozo].texto.slice(inicio.en, fin.en);
  return [trozos[inicio.trozo].texto.slice(inicio.en), ...trozos.slice(inicio.trozo + 1, fin.trozo).map(t => t.texto),
    trozos[fin.trozo].texto.slice(0, fin.en)].join(" ");
}
const encontrar = (leido: string) => buscarPasaje(secciones, leido).map(texto);

describe("buscar un pasaje leído en una foto", () => {
  it("tolera letras confundidas, tildes perdidas y palabras pegadas", () => {
    expect(encontrar("Despues subio al aItillo, dondeel viento rnovía las cuerdas"))
      .toEqual(["Después subió al altillo, donde el viento movía las cuerdas"]);
  });

  it("une palabras partidas, con guion de renglón o con guiones blandos en el EPUB", () => {
    expect(encontrar("su hermano afilaba las herra- mientas junto al pozo"))
      .toEqual(["su hermano afilaba las herramientas junto al pozo"]);
    const trozos: Trozo[] = [{ texto: "Una com\u00adpu\u00adta\u00addora des\u00adcon\u00adfia\u00adda miraba la ventana.", corta: true }];
    const [h] = buscarPasaje([prepararSeccion(trozos)], "computadora desconfiada miraba la ventana");
    const { inicio, fin } = ubicar(trozos, h.desde, h.hasta)!;
    expect(trozos[0].texto.slice(inicio.en, fin.en).replace(/\u00ad/g, "")).toBe("computadora desconfiada miraba la ventana");
  });

  it("sigue una palabra repartida entre negritas y separa dos párrafos pegados", () => {
    const trozos: Trozo[] = [
      { texto: "El fa", corta: true }, { texto: "rol", corta: false }, { texto: " del puerto", corta: false },
      { texto: "Nadie lo encendía", corta: true },
    ];
    const s = prepararSeccion(trozos);
    expect(s.letras).toBe("elfaroldelpuertonadieloencendia");
    expect(s.inicios.map(i => s.letras.slice(i, i + 3))).toEqual(["elf", "far", "del", "pue", "nad", "loe", "enc"]);
  });

  it("encuentra una frase que cruza dos párrafos", () => {
    expect(encontrar("silbaba una canción antigua. Hubo un silencio largo entre los dos. Nunca había visto el río"))
      .toEqual(["silbaba una canción antigua. Hubo un silencio largo entre los dos. Nunca había visto el río"]);
  });

  it("aguanta los huecos que deja la curva del lomo", () => {
    expect(encontrar("y encontró la carta de una teja rota. la habrá escondido aquí?», pensó. Nadie en el pueblo"))
      .toEqual(["y encontró la carta debajo de una teja rota. «¿Quién la habrá escondido aquí?», pensó. Nadie en el pueblo"]);
  });

  it("con un pasaje repetido devuelve todos los sitios y no elige por su cuenta", () => {
    const h = buscarPasaje(secciones, "Hubo un silencio largo entre los dos");
    expect(h.map(x => x.seccion).sort()).toEqual([0, 1]);
    expect(esSeguro(h, 7)).toBe(false);
  });

  it("no inventa un pasaje que no está", () => {
    expect(encontrar("los marineros brindaron por la reina antes de que saliera la luna")).toEqual([]);
    expect(encontrar("El inventario de la biblioteca municipal cabía en un solo folio doblado")).toEqual([]);
    expect(buscarPasaje([], "cualquier frase del mundo")).toEqual([]);
    expect(buscarPasaje([prepararSeccion([])], "cualquier frase del mundo")).toEqual([]);
  });

  it("con menos de cinco palabras no está seguro, aunque solo haya un sitio", () => {
    const h = buscarPasaje(secciones, "debajo de una teja");
    expect(h.map(texto)).toEqual(["debajo de una teja"]);
    expect(esSeguro(h, 4)).toBe(false);
    expect(esSeguro(h, 5)).toBe(true);
    expect(buscarPasaje(secciones, "el río")).toEqual([]); // demasiado corto para buscar
  });

  it("no se pasa del borde cuando la foto perdió una palabra de la orilla", () => {
    // Falta «dos» en medio y «sacos» se leyó mal al final del renglón.
    expect(encontrar("Berta contó los sacos veces y no dijo")).toEqual(["Berta contó los sacos dos veces y no dijo"]);
    expect(encontrar("cerraron el molino, contó los sacos")).toEqual(["cerraron el molino, Berta contó los sacos"]);
    // La última palabra se perdió del todo: termina en la última que sí se leyó.
    expect(encontrar("con las piedras blancas al aire y los")).toEqual(["con las piedras blancas al aire y los"]);
  });

  it("incluye la primera y la última palabra aunque estén mal leídas", () => {
    expect(encontrar("clespués subió al altillo, donde el vienlo")).toEqual(["Después subió al altillo, donde el viento"]);
  });

  it("no corta una palabra por la mitad", () => {
    expect(encontrar("mano afilaba las herramientas junto al pozo y silb"))
      .toEqual(["hermano afilaba las herramientas junto al pozo y silbaba"]);
  });
});
