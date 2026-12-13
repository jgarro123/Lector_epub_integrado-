// Pruebas unitarias del sistema de actualizaciones.
// Se ejecutan con:  npm test
import { describe, expect, it, vi } from "vitest";

// El plugin "opener" solo existe dentro de Tauri; en las pruebas lo sustituimos por uno falso.
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

import { buscarActualizacion, esMasNueva } from "./actualizaciones";

describe("esMasNueva", () => {
  it("detecta versiones más nuevas en cada posición", () => {
    expect(esMasNueva("0.1.1", "0.1.0")).toBe(true); // parche
    expect(esMasNueva("0.2.0", "0.1.9")).toBe(true); // menor
    expect(esMasNueva("1.0.0", "0.9.9")).toBe(true); // mayor
  });

  it("no considera más nueva una versión igual o anterior", () => {
    expect(esMasNueva("0.1.0", "0.1.0")).toBe(false);
    expect(esMasNueva("0.1.0", "0.1.1")).toBe(false);
  });

  it("compara números, no texto (0.10.0 es más nueva que 0.9.0)", () => {
    expect(esMasNueva("0.10.0", "0.9.0")).toBe(true);
  });
});

// Simula la respuesta de la API de GitHub sin usar internet.
function githubFalso(release: object | null, estado = 200) {
  return vi.fn(async () => new Response(JSON.stringify(release), { status: estado })) as unknown as typeof fetch;
}

const releaseV020 = {
  tag_name: "v0.2.0",
  html_url: "https://github.com/x/y/releases/tag/v0.2.0",
  draft: false,
  prerelease: false,
  assets: [
    { name: "MI-lector-0.2.0.apk", browser_download_url: "https://descarga/MI-lector-0.2.0.apk" },
    { name: "MI-lector-0.2.0-setup.exe", browser_download_url: "https://descarga/MI-lector-0.2.0-setup.exe" },
  ],
};

describe("buscarActualizacion", () => {
  it("en Android ofrece el APK de la versión nueva", async () => {
    const r = await buscarActualizacion("0.1.0", "android", githubFalso(releaseV020));
    expect(r).toEqual({ version: "0.2.0", url: "https://descarga/MI-lector-0.2.0.apk" });
  });

  it("en escritorio ofrece el instalador .exe", async () => {
    const r = await buscarActualizacion("0.1.0", "escritorio", githubFalso(releaseV020));
    expect(r?.url).toBe("https://descarga/MI-lector-0.2.0-setup.exe");
  });

  it("no avisa si ya tienes la última versión", async () => {
    expect(await buscarActualizacion("0.2.0", "android", githubFalso(releaseV020))).toBeNull();
  });

  it("si falta el archivo para tu plataforma, manda a la página de la versión", async () => {
    const sinApk = { ...releaseV020, assets: [releaseV020.assets[1]] };
    const r = await buscarActualizacion("0.1.0", "android", githubFalso(sinApk));
    expect(r?.url).toBe(releaseV020.html_url);
  });

  it("no molesta si GitHub responde con error (sin internet, sin versiones…)", async () => {
    expect(await buscarActualizacion("0.1.0", "android", githubFalso(null, 404))).toBeNull();
  });
});
