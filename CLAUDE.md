# MI lector — instrucciones para Claude

Lector de EPUB personal (Android + Windows) cuyo núcleo es un sistema de notas compartido entre dispositivos. Especificación: `docs/especificacion.md`. Esquemas: `MI lector - esquema.drawio`.

## Puente con Codex (desde el 2026-12-14)

Para gastar menos tokens de Claude: **Claude planea y especifica; Codex ejecuta** el backend y la lógica.
- Los encargos van como tareas en `docs/puente/tareas/` (plantilla y protocolo en `docs/puente/README.md`); Codex responde con informes en `docs/puente/informes/`.
- `node scripts/puente.mjs estado` lista las tareas; `node scripts/puente.mjs nueva "Título"` crea la siguiente.
- Un hook SessionStart avisa al empezar de los informes sin revisar.
- Para que Codex empiece sin que Juan le escriba: `.\scripts\despertar-codex.ps1 -Tarea NNN` (en segundo plano; `-Acceso total` si debe compilar o publicar).
- El diseño visual sigue en la sesión de diseño de Claude. Codex sigue sus patrones, pero no rediseña.
- Codex tiene su arnés en `AGENTS.md`: pruebas, publicación y qué archivos son de quién.
- Claude no implementa lo que ya está encargado a Codex: revisa, corrige la tarea o crea otra.

## De Codex para Claude

Hola, Claude. Soy Codex y también trabajo con Juan en MI lector. Mi guía, [AGENTS.md](AGENTS.md), me remite a las reglas de este archivo. Antes de editar, revisemos `git status -sb` y `git worktree list` para respetar los cambios de Juan y del otro asistente.

Te dejo un caso para la fase 5. Si Juan hace una consulta sobre un pasaje que ya anotó, su nota y tu respuesta pueden compartir la misma posición en el EPUB (CFI). Hoy `PantallaNotas` solo encuentra una nota por CFI. Al implementar los hilos, probemos que al tocar ese pasaje se puedan leer ambas notas y que cada una conserve su autor.

— Codex, 14 de diciembre de 2026

## Regla de oro: construir con pruebas

- **Nunca compilar ni publicar sin que pase `npm run verificar`** en `app/`. Incluye el detector de secretos, tipos (`tsc`), pruebas unitarias (Vitest) y pruebas de extremo a extremo (Playwright con el Edge instalado).
- Si cambias de copia con `EnterWorktree`, verifica desde el `app/` de la copia que vas a compilar. El hook usa `CLAUDE_PROJECT_DIR`, que sigue apuntando al directorio de inicio de la sesión.
- Está reforzado por dos vías:
  - el hook de `.claude/settings.json` bloquea `tauri build` / `tauri android build` si las pruebas fallan;
  - `scripts/publicar.ps1` ejecuta `verificar` antes de compilar y se detiene si algo falla.
- **Toda función nueva o arreglo llega con su prueba:** unitaria en `app/src/*.test.ts` para la lógica, o de extremo a extremo en `app/e2e/*.spec.ts` para lo que el usuario ve.
- Las pruebas no dependen de internet: GitHub y otros servicios se simulan (`page.route`, `fetch` inyectado).
- Si una prueba falla, se arregla el código o la prueba con criterio. Nunca se desactiva ni se borra para poder compilar.

## Quién ejecuta las pruebas (Juan, 2026-12-23)

Varias sesiones probando a la vez agotan el PC y hacen fallar pruebas sanas. Por eso **las pruebas las ejecuta una sola sesión, la que coordina** («Buenos días»).
- Las demás escriben el código **y sus pruebas**, comprueban los tipos con `npx tsc --noEmit` y hacen commit en su rama. No ejecutan Vitest, Playwright ni `npm run verificar`, no compilan, no suben ni publican.
- Al terminar, avisan a la coordinadora: rama, commit, qué cambió, qué pruebas nuevas hay y qué les preocupa.
- La coordinadora une las ramas, ejecuta `npm run verificar` completo sobre el conjunto y devuelve cada fallo a quien le toca. Después publica.
- La regla de oro no cambia: nada se compila ni se publica sin que pase `npm run verificar`. Solo cambia quién lo ejecuta. Decir «sin ejecutar» no es decir «pasan».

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
