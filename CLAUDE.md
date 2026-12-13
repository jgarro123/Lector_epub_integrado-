# MI lector — instrucciones para Claude

Lector de EPUB personal (Android + Windows) cuyo núcleo es un sistema de notas compartido entre dispositivos. Especificación: `docs/especificacion.md`. Esquemas: `MI lector - esquema.drawio`.

## Regla de oro: construir con pruebas

- **Nunca compilar ni publicar sin que pase `npm run verificar`** (en `app/`): tipos (`tsc`), pruebas unitarias (Vitest) y pruebas de extremo a extremo (Playwright con el Edge instalado).
- Está reforzado por dos vías:
  - el hook de `.claude/settings.json` bloquea `tauri build` / `tauri android build` si las pruebas fallan;
  - `scripts/publicar.ps1` ejecuta `verificar` antes de compilar y se detiene si algo falla.
- **Toda función nueva o arreglo llega con su prueba:** unitaria en `app/src/*.test.ts` para la lógica, o de extremo a extremo en `app/e2e/*.spec.ts` para lo que el usuario ve.
- Las pruebas no dependen de internet: GitHub y otros servicios se simulan (`page.route`, `fetch` inyectado).
- Si una prueba falla, se arregla el código o la prueba con criterio. Nunca se desactiva ni se borra para poder compilar.

## Comandos (en `app/`)

- `npm test`: pruebas unitarias.
- `npm run test:e2e`: pruebas de extremo a extremo.
- `npm run verificar`: todo lo anterior más la comprobación de tipos.
- `npm run dev`: la app en el navegador (puerto 1420).
- Publicar una versión: `.\scripts\publicar.ps1 -Version X.Y.Z -Notas "..."` (desde la raíz).

## Estilo

- El usuario está aprendiendo TypeScript: código claro, con comentarios en español que expliquen el porqué.
- Textos de la interfaz en español.
- **El repositorio es público: ningún secreto entra en él.** La clave de firma y su contraseña viven en `%USERPROFILE%\.milector\`; la credencial OAuth, en `app/.env.local` (ignorado). `scripts/revisar-secretos.mjs` lo comprueba en `verificar` y antes de cada commit (`git config core.hooksPath scripts/git-hooks`). Nunca saltarse ese control.
- Los tokens de acceso a Google Drive se guardan solo en el dispositivo, nunca en el repositorio ni en archivos del Drive.
