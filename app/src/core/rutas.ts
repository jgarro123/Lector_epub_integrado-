// Nombres de los archivos en la carpeta oculta del Drive (appDataFolder).
// Regla de oro (§5): cada dispositivo escribe solo SUS archivos y lee los de todos.
// Se usan desde la Fase 4; están aquí para que la app y el servidor de Claude usen los mismos.

export const CLAUDE = "claude"; // el servidor MCP escribe como si fuera un dispositivo más

// Queda fuera del inventario de archivos activos. El id permite distinguir
// respaldos de varias copias del mismo equipo sin alterar su contenido.
export function nombreRespaldo(ruta: string, idDrive: string) {
  return "respaldos/duplicados/" + ruta.split("/").join("_") + "." + idDrive + ".json";
}

export const rutas = {
  biblioteca: (dispositivoId: string) => `biblioteca/${dispositivoId}.json`,
  progreso: (dispositivoId: string) => `progreso/${dispositivoId}.json`,
  lecturas: (dispositivoId: string) => `lecturas/${dispositivoId}.json`, // días de lectura (el registro)
  dispositivo: (dispositivoId: string) => `dispositivos/${dispositivoId}.json`,
  notas: (libroId: string, autorId: string) => `notas/${libroId}/${autorId}.json`,
  paletas: (dispositivoId: string) => `paletas/${dispositivoId}.json`,
  // Las hojas a mano. La marca va en el nombre: una imagen nunca se reescribe, y así quien lee el
  // índice nunca recibe otra distinta de la que se le anunció.
  escritas: (dispositivoId: string) => `escritas/${dispositivoId}.json`,
  hojaEscrita: (dispositivoId: string, paginaId: string, marca: string) =>
    `escritas/${dispositivoId}/${paginaId}-${marca}.webp`,
  grafo: (libroId: string, autorId: string) => `grafo/${libroId}/${autorId}.json`,
};

/** Carpeta visible de tu Drive donde irán los EPUB (Fase 4). */
export const CARPETA_LIBROS = ["MI lector", "Libros"];
