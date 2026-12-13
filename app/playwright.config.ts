// Configuración de las pruebas de extremo a extremo (Playwright).
// Arrancan la app web con Vite y la manejan con el Microsoft Edge instalado en el PC,
// como lo haría una persona: abrir un libro, pasar páginas, recargar…
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  reporter: "list",
  use: {
    baseURL: "http://localhost:1420",
    channel: "msedge",
    viewport: { width: 1000, height: 700 },
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:1420",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
