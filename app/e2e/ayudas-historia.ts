// Una historia de hace meses, puesta directamente en la base de datos, y todo lo guardado para comparar.
import { expect, type Page } from "@playwright/test";
import type { DiaDeLectura, Libro } from "../src/core/modelo";
import type { Nota } from "../src/core/notas";
import { abrir, guardadoQuieto } from "./ayudas-cajon";
import { HOY } from "./ayudas-sembrar";
import { mostrarBarras } from "./barras";

export const historia = (page: Page) => page.locator("#historia");
export const portada = (page: Page, titulo: string) => historia(page).locator(".cubierta", { hasText: titulo });

/** `leido`: hace cuántos días. `sinFicha`: hay días y notas de él, pero ya no consta cuál era. */
export interface LibroSembrado { titulo: string; leido: number[]; terminadoHace?: number; conNotas?: boolean; sinFicha?: boolean }

/** Días seguidos: «rango(12, 10)» es hace 12, 11 y 10 días. */
export const rango = (desde: number, hasta: number) => Array.from({ length: desde - hasta + 1 }, (_, i) => desde - i);

/** El día local de hace unos días, como lo guarda la app. */
function diaHace(dias: number, hoy: Date) {
  const d = new Date(hoy);
  d.setDate(d.getDate() - dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Abre el libro de prueba, vuelve a la biblioteca y le pone compañía. El de prueba queda leído hoy.
 * Siempre es el mismo día, para que los meses caigan igual; con Drive no, que mira el reloj de verdad.
 */
export async function sembrarHistoria(page: Page, sembrados: LibroSembrado[], { relojDeVerdad = false } = {}) {
  const hoy = relojDeVerdad ? new Date() : HOY;
  const haceDias = (dias: number) => new Date(hoy.getTime() - dias * 86_400_000).toISOString();
  if (!relojDeVerdad) await page.clock.setFixedTime(HOY);
  await abrir(page);
  await guardadoQuieto(page);
  await mostrarBarras(page);
  await page.locator("#btn-biblioteca").click();
  await expect(page.locator(".libro-abrir")).toBeVisible();
  const filas = sembrados.map((s, i) => {
    const libroId = String(i + 1).repeat(64).slice(0, 64);
    const lecturas: DiaDeLectura[] = s.leido.map(hace => ({
      libroId, dia: diaHace(hace, hoy), dispositivoId: "tablet", desdeFraccion: 0.3, hastaFraccion: 0.5, minutos: 10,
      actualizadoEn: haceDias(hace),
    }));
    const notas = !s.conNotas ? [] : s.leido.map((hace, k) => {
      const creadoEn = haceDias(hace);
      return {
        id: `nota-${i}-${k}`, libroId, tipo: "subrayado", autor: "yo", dispositivoId: "tablet", contenido: "", etiquetas: [], enlaces: [],
        color: "#f2ca52", estilo: "fondo", ancla: { cfi: "epubcfi(/6/2!/4/2/1:0)", fraccion: 0.4, cita: "Una cita", prefijo: "", sufijo: "" },
        creadoEn, actualizadoEn: creadoEn, version: 1, borrado: false, schemaVersion: 1,
      } as Nota;
    });
    const libro: Partial<Libro> & { libroId: string } = {
      libroId, titulo: s.titulo, ...(s.terminadoHace !== undefined && { terminadoEn: diaHace(s.terminadoHace, hoy), marcaEn: haceDias(s.terminadoHace) }),
    };
    return { libro: s.sinFicha ? undefined : libro, lecturas, notas };
  });
  await page.evaluate(filas => new Promise<void>((listo, fallo) => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const tx = bd.result.transaction(["libros", "archivos", "lecturas", "notas"], "readwrite");
      const libros = tx.objectStore("libros").getAll(), archivos = tx.objectStore("archivos").getAll();
      archivos.onsuccess = () => {
        for (const { libro, lecturas, notas } of filas) {
          if (libro) {
            tx.objectStore("libros").put({ ...libros.result[0], ...libro });
            tx.objectStore("archivos").put({ ...archivos.result[0], libroId: libro.libroId });
          }
          for (const l of lecturas) tx.objectStore("lecturas").put(l);
          for (const n of notas) tx.objectStore("notas").put(n);
        }
      };
      tx.oncomplete = () => { bd.result.close(); listo(); };
      tx.onabort = () => fallo(tx.error);
    };
  }), filas);
}

/** Entra en la historia. Espera a que se vea la primera portada. */
export async function abrirHistoria(page: Page) {
  await page.getByRole("tab", { name: "Historia" }).click();
  await expect(historia(page)).toBeVisible();
  await expect(historia(page).locator(".cubierta").first()).toBeVisible();
}

/** Todo lo que hay guardado en el dispositivo, tabla por tabla. De los archivos, su tamaño. */
async function volcado(page: Page) {
  return page.evaluate(() => new Promise<Record<string, unknown[]>>((listo, fallo) => {
    const abrir = indexedDB.open("mi-lector");
    abrir.onerror = () => fallo(abrir.error);
    abrir.onsuccess = () => {
      const bd = abrir.result, tablas = [...bd.objectStoreNames], tx = bd.transaction(tablas);
      const todo: Record<string, unknown[]> = {};
      for (const tabla of tablas) {
        const claves = tx.objectStore(tabla).getAllKeys(), valores = tx.objectStore(tabla).getAll();
        valores.onsuccess = () => {
          todo[tabla] = claves.result.map((clave, i) => [clave, JSON.parse(JSON.stringify(valores.result[i] ?? null, (_k, v) =>
            v instanceof Blob ? { tipo: v.type, bytes: v.size } : v))]);
        };
      }
      tx.oncomplete = () => { bd.close(); listo(todo); };
      tx.onabort = () => fallo(tx.error);
    };
  }));
}

/** Lo mismo, cuando ya nadie está escribiendo. */
export async function todoLoGuardado(page: Page) {
  let anterior = "";
  await expect.poll(async () => {
    const texto = JSON.stringify(await volcado(page)), igual = texto === anterior;
    anterior = texto;
    return igual;
  }, { intervals: [400] }).toBe(true);
  return volcado(page);
}

/** Qué se está mirando: el tamaño de la espina y cuánto se ha desplazado. */
export const lugar = (page: Page) => historia(page).evaluate(el => ({
  ancho: el.querySelector<HTMLElement>(".mundo")!.style.width, izquierda: Math.round(el.querySelector(".abierto")!.scrollLeft),
}));
