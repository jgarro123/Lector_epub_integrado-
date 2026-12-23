// Las hojas escritas a mano, por Drive (docs/nota-escrita.md §4.5). La tablet publica una imagen de
// cada página y un índice que dice de qué nota es; los demás dispositivos las descargan para verlas.
// Va después de las notas y por su cuenta: una imagen que falla no debe retener una nota.
import {
  cargarHoja, cargarPublicadas, guardarHojaRecibida, guardarPublicadas, guardarRecibido, hojasRecibidas,
  listarEscritas, listarRecibidos,
} from "./almacen";
import {
  autorDeIndice, crearIndice, IndiceMasNuevo, leerIndice, masRecientes, type Escrita, type EscritaPublicada, type PaginaPublicada,
} from "./core/escritas";
import { rutas } from "./core/rutas";
import { jsonEstable } from "./core/sincronizacion";
import type { ArchivoDrive, Drive } from "./drive";
import { comprobarConexion } from "./inventario-sync";

type Transporte = Pick<Drive, "leerJson" | "crearJson" | "actualizarJson" | "crearImagen" | "descargarImagen" | "borrar">;

/** Lo que se publica de una hoja, sin los ids de las imágenes. */
function publicar({ marca: _local, paginas, ...e }: Escrita): EscritaPublicada {
  return { ...e, paginas: paginas.map(({ paginaId, marca, escrita, estado, enlaces }) =>
    ({ paginaId, marca, escrita, estado, ...(enlaces?.length && { enlaces }) })) };
}

// Una hoja que se abrió y quedó en blanco no le dice nada a los demás dispositivos.
const conAlgo = (todas: Escrita[]) => todas.filter(e => e.paginas.some(p => p.escrita));

const sinIds = (registros: EscritaPublicada[]) =>
  registros.map(e => ({ ...e, paginas: e.paginas.map(({ imagen: _id, ...p }) => p) }));

/** ¿Hay tinta que los demás dispositivos todavía no conocen? */
export async function hayEscritasPorSubir(): Promise<boolean> {
  const [propias, publicadas] = await Promise.all([listarEscritas(), cargarPublicadas()]);
  return jsonEstable(conAlgo(propias).map(publicar)) !== jsonEstable(sinIds(publicadas ?? []));
}

/** `inventario` es la lista de Drive que ya pidió la sincronización de las notas. */
export async function sincronizarEscritas(
  drive: Transporte, inventario: readonly ArchivoDrive[], dispositivoId: string, ahora = new Date(),
) {
  const avisos: string[] = [];
  await subir(drive, inventario, dispositivoId, ahora, avisos);
  const cambio = await recibir(drive, inventario, dispositivoId, avisos);
  return { cambio, avisos };
}

async function subir(
  drive: Transporte, inventario: readonly ArchivoDrive[], dispositivoId: string, ahora: Date, avisos: string[],
) {
  const [propias, antes] = await Promise.all([listarEscritas(), cargarPublicadas()]);
  const hojas = conAlgo(propias);
  if (!hojas.length) return;
  const enDrive = new Map(inventario.map(f => [f.name, f.id]));
  const anteriores = new Map((antes ?? []).flatMap(e => e.paginas).map(p => [p.paginaId, p]));
  const vigentes = new Set<string>();
  let faltan = 0;

  // Primero las imágenes y después el índice, para que nunca anuncie algo que aún no está.
  async function conImagen(p: PaginaPublicada): Promise<PaginaPublicada> {
    if (!p.escrita || !p.marca) return p;
    const ruta = rutas.hojaEscrita(dispositivoId, p.paginaId, p.marca);
    let id = enDrive.get(ruta);
    try {
      const imagen = id ? undefined : await cargarHoja(p.paginaId);
      if (imagen) id = (await drive.crearImagen(ruta, imagen)).id;
    } catch (error) {
      comprobarConexion(error);
      console.warn("No se pudo subir una hoja a mano", error);
    }
    if (id) {
      vigentes.add(ruta);
      return { ...p, imagen: id };
    }
    faltan++;
    // Mientras tanto se sigue anunciando la imagen anterior, si todavía está en Drive.
    const previa = anteriores.get(p.paginaId);
    const rutaPrevia = previa && rutas.hojaEscrita(dispositivoId, p.paginaId, previa.marca);
    if (!previa?.imagen || enDrive.get(rutaPrevia!) !== previa.imagen) return { ...p, marca: "" };
    vigentes.add(rutaPrevia!);
    // Con sus propios enlaces: los nuevos señalarían un sitio equivocado de la imagen anterior.
    const { enlaces: _nuevos, ...resto } = p;
    return { ...resto, marca: previa.marca, imagen: previa.imagen, ...(previa.enlaces && { enlaces: previa.enlaces }) };
  }

  const registros: EscritaPublicada[] = [];
  for (const e of hojas) {
    const { paginas, ...resto } = publicar(e);
    const listas: PaginaPublicada[] = [];
    for (const p of paginas) listas.push(await conImagen(p));
    registros.push({ ...resto, paginas: listas });
  }
  if (faltan) avisos.push(faltan === 1 ? "No se pudo subir una hoja a mano. Se reintentará." :
    `No se pudieron subir ${faltan} hojas a mano. Se reintentará.`);

  const ruta = rutas.escritas(dispositivoId);
  // Si una respuesta perdida dejó dos índices, se sigue escribiendo siempre en el mismo.
  const [indice] = inventario.filter(f => f.name === ruta).map(f => f.id).sort();
  if (!indice || jsonEstable(registros) !== jsonEstable(antes ?? [])) {
    const datos = crearIndice(dispositivoId, ahora.toISOString(), registros);
    if (indice) await drive.actualizarJson(indice, datos);
    else await drive.crearJson(ruta, datos);
    await guardarPublicadas(registros);
  }

  // Cada vez que se escribe en una página nace otra imagen. Las reemplazadas ya no las nombra nadie:
  // sin esto, una página muy trabajada iría llenando el Drive. La carpeta solo tiene las de este dispositivo.
  const carpeta = ruta.slice(0, -".json".length) + "/";
  for (const f of inventario) {
    if (!f.name.startsWith(carpeta) || vigentes.has(f.name)) continue;
    await drive.borrar(f.id).catch(error => {
      comprobarConexion(error);
      console.warn("No se pudo retirar una imagen anterior", error);
    });
  }
}

async function recibir(
  drive: Transporte, inventario: readonly ArchivoDrive[], dispositivoId: string, avisos: string[],
): Promise<boolean> {
  const guardados = new Map((await listarRecibidos()).map(r => [r.id, r]));
  let cambio = false;
  for (const { id, name, modifiedTime } of inventario) {
    const autor = autorDeIndice(name);
    if (!autor || autor === dispositivoId) continue;
    if (modifiedTime && guardados.get(id)?.modifiedTime === modifiedTime) continue;
    try {
      const recibido = { id, modifiedTime, indice: leerIndice(await drive.leerJson(id), autor) };
      await guardarRecibido(recibido);
      guardados.set(id, recibido);
      cambio = true;
    } catch (error) {
      comprobarConexion(error);
      // Se conserva lo que ya se había recibido de ese dispositivo.
      avisos.push(error instanceof IndiceMasNuevo
        ? "Otro dispositivo usa una versión más nueva de MI lector. Actualiza esta app para ver sus hojas a mano."
        : "No se pudieron leer las hojas a mano de otro dispositivo. Se reintentará.");
    }
  }

  const locales = await hojasRecibidas();
  // De la más reciente a la más antigua: si dos índices conocen la misma página, vale la última.
  const paginas = new Map<string, PaginaPublicada>();
  for (const { indice } of masRecientes([...guardados.values()])) {
    for (const p of indice.registros.flatMap(e => e.paginas)) if (!paginas.has(p.paginaId)) paginas.set(p.paginaId, p);
  }
  const pendientes = [...paginas.values()].filter(p => p.escrita && p.imagen && p.marca && locales.get(p.paginaId) !== p.marca);
  let faltan = 0, sinEspacio = false;
  for (let i = 0; i < pendientes.length && !sinEspacio; i += 4) {
    await Promise.all(pendientes.slice(i, i + 4).map(async p => {
      try {
        await guardarHojaRecibida(p.paginaId, p.marca, await drive.descargarImagen(p.imagen!));
        cambio = true;
      } catch (error) {
        comprobarConexion(error);
        if (error instanceof Error && error.name === "QuotaExceededError") sinEspacio = true;
        else faltan++;
        console.warn("No se pudo descargar una hoja a mano", error);
      }
    }));
  }
  if (sinEspacio) avisos.push("No hay espacio para descargar las hojas a mano.");
  else if (faltan) avisos.push(faltan === 1 ? "No se pudo descargar una hoja a mano. Se reintentará." :
    `No se pudieron descargar ${faltan} hojas a mano. Se reintentará.`);
  return cambio;
}
