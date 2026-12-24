// Configuración de las pruebas de extremo a extremo (Playwright).
// Arrancan la app web con Vite y la manejan con el Microsoft Edge instalado en el PC,
// como lo haría una persona: abrir un libro, pasar páginas, recargar…
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  // Cada una abre su Edge. Por defecto serían 8 a la vez, que agotan la memoria de este PC (16 GB) y
  // hacen fallar pruebas sanas. Con 3 pasa el conjunto entero en unos 3 minutos (medido el 2026-12-23).
  workers: 3,
  reporter: "list",
  use: {
    // Puerto propio para las pruebas (no el 1420 de desarrollo): así nunca prueban por error
    // una app que otra sesión o tú tengáis abierta con otro código.
    baseURL: "http://localhost:1430",
    channel: "msedge",
    viewport: { width: 1000, height: 700 },
    // Sin la animación al abrir, que taparía la app 4 segundos en cada prueba. La suya es entrada.spec.ts.
    storageState: { cookies: [], origins: [{ origin: "http://localhost:1430", localStorage: [{ name: "mi-lector.entrada", value: "no" }] }] },
  },
  webServer: {
    command: "npm run dev -- --port 1430 --strictPort",
    url: "http://localhost:1430",
    reuseExistingServer: false,
    timeout: 60_000,
    // Credencial falsa para las pruebas (Google está simulado). Tiene prioridad sobre app/.env.local.
    env: {
      VITE_GOOGLE_CLIENT_ID: "id-de-prueba.apps.googleusercontent.com",
      VITE_GOOGLE_CLIENT_SECRET: "secreto-de-prueba",
    },
  },
});
