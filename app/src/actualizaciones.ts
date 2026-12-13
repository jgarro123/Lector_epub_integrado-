// Sistema de actualizaciones, v1.
// Cada versión se publica en GitHub Releases con su APK (Android) y su instalador (Windows).
// Al abrir, la app pregunta a GitHub cuál es la última versión; si es más nueva que la instalada,
// muestra un aviso con un botón que abre la descarga en el navegador del dispositivo.
import { openUrl } from "@tauri-apps/plugin-opener";

const REPOSITORIO = "jgarro123/Lector_epub_integrado-";

export interface Actualizacion {
  version: string;
  url: string; // enlace directo al archivo para este dispositivo (o a la página de la versión)
}

interface ReleaseGitHub {
  tag_name: string;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
  assets: { name: string; browser_download_url: string }[];
}

export type Plataforma = "android" | "escritorio";

/**
 * Pregunta a GitHub por la última versión publicada.
 * `plataforma` y `pedir` tienen valores por defecto; las pruebas los sustituyen
 * para simular otro dispositivo o una respuesta de GitHub sin usar internet.
 */
export async function buscarActualizacion(
  versionInstalada: string,
  plataforma: Plataforma = detectarPlataforma(),
  pedir: typeof fetch = (...args) => fetch(...args),
): Promise<Actualizacion | null> {
  const respuesta = await pedir(`https://api.github.com/repos/${REPOSITORIO}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!respuesta.ok) return null; // sin internet, sin versiones publicadas, etc.: no molestamos

  const release = (await respuesta.json()) as ReleaseGitHub;
  const version = release.tag_name.replace(/^v/, "");
  if (!esMasNueva(version, versionInstalada)) return null;

  const extension = plataforma === "android" ? ".apk" : ".exe";
  const archivo = release.assets.find((a) => a.name.toLowerCase().endsWith(extension));
  return { version, url: archivo?.browser_download_url ?? release.html_url };
}

export function abrirDescarga(url: string) {
  return openUrl(url);
}

/** Compara versiones tipo 1.2.3: ¿es "a" más nueva que "b"? */
export function esMasNueva(a: string, b: string): boolean {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

export function detectarPlataforma(): Plataforma {
  return /android/i.test(navigator.userAgent) ? "android" : "escritorio";
}
