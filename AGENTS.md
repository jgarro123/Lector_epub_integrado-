# MI lector — instrucciones para Codex

Lee [CLAUDE.md](CLAUDE.md) antes de editar: ahí están las reglas que compartimos (pruebas, estilo, secretos).
Lector de EPUB personal (Android + Windows) cuyo núcleo son las notas compartidas entre dispositivos.
Especificación: [docs/especificacion.md](docs/especificacion.md). Diseño: [docs/diseno.md](docs/diseno.md).

## Tu papel: ejecutar las tareas del puente

Trabajamos en equipo para gastar menos (decisión de Juan, 2026-12-14):
- **Claude planea y especifica.** Deja cada encargo como un archivo en [docs/puente/tareas/](docs/puente/tareas/).
- **Tú (Codex) ejecutas** el backend y la lógica, con sus pruebas, y respondes con un informe en [docs/puente/informes/](docs/puente/informes/).
- **El diseño visual lo lleva la sesión de diseño de Claude.** Puedes seguir sus patrones, pero no rediseñes.

El protocolo completo está en [docs/puente/README.md](docs/puente/README.md). En resumen:
1. `node scripts/puente.mjs estado` muestra las tareas pendientes. Toma la de número más bajo con `Estado: pendiente`.
2. Cambia su `Estado:` a `en curso` y crea la rama `codex/NNN-nombre-corto` desde `main`.
3. Haz lo que pide, con sus pruebas. Si algo de la tarea no cuadra con el código, no improvises: anótalo como pregunta en el informe.
4. `npm run verificar` en `app/` tiene que pasar entero.
5. Escribe el informe `docs/puente/informes/NNN.md` con la plantilla, pon `Estado: hecha` en la tarea y haz commit en tu rama.
6. Si la tarea dice `Integrar: sí`, fusiona tu rama en `main` y haz `git push`. Si dice `Publicar: sí`, publica con `scripts/publicar.ps1` (ver abajo). Si no lo dice, déjalo en la rama: Juan o Claude lo revisan.

## Qué archivos son de quién

| Dueño | Archivos |
|---|---|
| **Codex** (por encargo) | `app/src/core/`, `app/src/*.ts` de lógica (almacen, biblioteca, notas, lector, pantalla-*.ts, main.ts), `app/src-tauri/`, `app/src/**/*.test.ts`, `app/e2e/*.spec.ts`, `scripts/` |
| **Diseño (Claude)** | `app/src/styles.css`, `tema*.ts`, `tipografia.ts`, `catalogo-fuentes.ts`, `fuentes.ts`, `diseno/`, `docs/diseno.md` |
| **Claude (planificación)** | `docs/especificacion.md`, `MI lector - esquema.drawio`, `docs/puente/tareas/` |

`app/index.html` es compartido. Si cambias su estructura (ids o clases nuevos), apúntalo en el informe para que el diseño lo vista. Para las pantallas nuevas, usa un estilo funcional mínimo con las variables del tema (`--papel`, `--tinta`, `--borde`, `--acento`, `--e1`…`--e6`, `--toque`) y márcalo como PROVISIONAL.

## Arnés: pruebas

- `npm run verificar` (en `app/`) es el control de calidad. Incluye detector de secretos, `tsc`, Vitest y Playwright con el Edge instalado.
- Toda función nueva llega con su prueba: unitaria en `app/src/*.test.ts` (lógica) o de extremo a extremo en `app/e2e/*.spec.ts` (lo que se ve).
- Las pruebas nunca dependen de internet: GitHub y Google se simulan (`page.route`, `fetch` inyectado).
- Las e2e usan su propio puerto (1430). Si en la misma copia hay un `npm run dev` abierto, verifica sin él.
- Las pruebas de IndexedDB van con `// @vitest-environment node` (el Blob de happy-dom no sobrevive al clonado).
- En las e2e del lector, el texto está dentro de iframes: mira `app/e2e/notas.spec.ts` (`capitulo`, `seleccionar`, `tocarMarca`).
- **Nunca** desactives ni borres una prueba para que pase. Arregla el código o la prueba con criterio.
- Encadena con `&&` o comprueba el código de salida: no hagas commit si `verificar` falló.

## Arnés: publicar una versión (solo si la tarea lo pide)

Desde la raíz, en PowerShell, con estas variables (sin ellas falla de formas confusas):

```powershell
$env:TEMP = "C:\Android\tmp"; $env:TMP = "C:\Android\tmp"
$env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=C:\Android\tmp"
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot"
$env:ANDROID_HOME = "C:\Android\Sdk"; $env:NDK_HOME = "C:\Android\Sdk\ndk\30.0.16248370"
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:JAVA_HOME\bin;C:\Program Files\GitHub CLI;" + $env:Path
.\scripts\publicar.ps1 -Version X.Y.Z -Notas "Qué cambia, en español y para Juan"
```

- `publicar.ps1` verifica, sube la versión, compila el APK firmado, hace commit y etiqueta, empuja y crea la versión en GitHub Releases.
- Si falla un DNS («No such host is known»), resuelve el host con `Resolve-DnsName` y reintenta.
- La versión sube el último número para arreglos (0.3.3) y el del medio para entregas de fase (0.4.0).

## Reglas que no se negocian

- **El repositorio es público.** Ningún secreto entra en él: la clave de firma vive en `%USERPROFILE%\.milector\` y la credencial OAuth en `app/.env.local` (ignorado). El hook `pre-commit` (`scripts/revisar-secretos.mjs`) lo vigila. No te lo saltes (`--no-verify` prohibido).
- El hook `pre-push` ejecuta `verificar` antes de cada push (`git config core.hooksPath scripts/git-hooks`, ya configurado).
- Comentarios en español que expliquen el porqué; Juan está aprendiendo TypeScript. Textos de la interfaz en español.
- Las notas: `creadoEn` es inmutable, el borrado es lógico y la versión sube con cada cambio (§2.5, §2.2.1). Hojear o pasar páginas hacia adelante no cuenta como leer (§3.3).
- Respeta el trabajo de las demás sesiones: `git status -sb`, `git worktree list` y `git diff --stat HEAD...<rama>` antes de tocar algo que otra rama esté cambiando.
