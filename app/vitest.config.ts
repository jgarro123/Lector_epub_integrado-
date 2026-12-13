// Configuración de las pruebas unitarias (Vitest).
// happy-dom imita el navegador (document, navigator…) dentro de Node.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts"],
  },
});
