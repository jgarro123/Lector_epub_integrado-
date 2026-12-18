import { describe, expect, it } from "vitest";
import { grupoDeSeccion, masAdelante, TurnoBusqueda } from "./busqueda";

describe("resultados de la lupa", () => {
  it("agrupa secciones por el índice, distingue títulos iguales y cubre libros sin índice", () => {
    const indice = [
      { fraccion: 0.1, etiqueta: "Carta", href: "c1.xhtml" },
      { fraccion: 0.6, etiqueta: "Carta", href: "c2.xhtml" },
    ];
    expect(grupoDeSeccion(indice, 1, 0.1, "")).toEqual({ id: 0, titulo: "Carta" });
    expect(grupoDeSeccion(indice, 2, 0.4, "").id).toBe(0);
    expect(grupoDeSeccion(indice, 3, 0.6, "").id).toBe(1);
    expect(grupoDeSeccion(indice, 0, 0, "Prólogo")).toEqual({ id: -1, titulo: "Prólogo" });
    expect(grupoDeSeccion([], 0, 0, "").titulo).toBe("Sección 1");
  });

  it("tapa las secciones futuras y las palabras posteriores a la página en la misma sección", () => {
    const pagina = "epubcfi(/6/4!/4/2,/1:10,/1:90)";
    const dentro = "epubcfi(/6/4!/4/2,/1:70,/1:75)";
    const despues = "epubcfi(/6/4!/4/2,/1:96,/1:99)";
    expect(masAdelante(0, 0.2, 0.5, dentro)).toBe(false);
    expect(masAdelante(0.7, 1, 0.5, dentro)).toBe(true);
    expect(masAdelante(0.2, 0.7, 0.5, dentro, pagina)).toBe(false);
    expect(masAdelante(0.2, 0.7, 0.5, despues, pagina)).toBe(true);
    expect(masAdelante(0.5, 0.7, 0.5, "epubcfi(/6/6!/4/2/1:0)", pagina)).toBe(true);
    expect(masAdelante(0.2, 0.7, 0.5, dentro)).toBe(true);
  });

  it("recibe lotes parciales y cancela sin mezclar respuestas ni avisar de un final antiguo", async () => {
    const turno = new TurnoBusqueda();
    const eventos: string[] = [];
    let continuar!: () => void;
    const espera = new Promise<void>(resolve => { continuar = resolve; });
    let recibido!: () => void;
    const primero = new Promise<void>(resolve => { recibido = resolve; });
    const anotar = (s: string) => { eventos.push(s); };
    void turno.ejecutar(async function* () {
      try { yield "primera"; await espera; yield "tardía"; }
      finally { anotar("cancelada"); }
    }, s => { anotar(s); recibido(); }, () => anotar("fin antiguo"), () => anotar("error"));
    await primero;
    const nueva = turno.ejecutar(async function* () { yield "nueva"; }, anotar,
      () => anotar("fin"), () => anotar("error"));
    continuar();
    await nueva;
    expect(eventos).toEqual(["primera", "cancelada", "nueva", "fin"]);
  });

  it("cancelar al cerrar evita que arranque la consulta pendiente y permite otra tras un fallo", async () => {
    const turno = new TurnoBusqueda();
    const eventos: string[] = [];
    const ejecutar = (fallar: boolean) => turno.ejecutar(async function* () {
      if (fallar) throw new Error("sin sección");
      yield "pasaje";
    }, s => eventos.push(s), () => eventos.push("fin"), () => eventos.push("error"));
    const anterior = ejecutar(false);
    turno.cancelar();
    await anterior;
    await ejecutar(true);
    await ejecutar(false);
    expect(eventos).toEqual(["error", "pasaje", "fin"]);
  });
});
