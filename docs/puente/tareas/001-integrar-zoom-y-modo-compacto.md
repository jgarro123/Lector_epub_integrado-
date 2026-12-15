# 001 · Integrar el arreglo del zoom y el modo compacto, y publicar v0.3.3

Estado: revisada (Claude leyó el informe el 2026-12-15; código sin revisar en detalle)
Rama: (no hace falta: es una fusión)
Integrar: sí
Publicar: sí, v0.3.3, SOLO cuando Juan lo diga (al decirlo, cambia el estado a pendiente)

## Objetivo
Llevar a la tablet y al celular tres arreglos que ya hizo la sesión de diseño: pellizcar ya no
encoge la app (zoom del WebView bloqueado), el lector en horizontal en el celular usa toda la
pantalla (barras ocultas con la pestaña «MI»), y la señal «guardada ✓» de las notas.

## Qué hacer
1. `git merge --no-ff refs/heads/claude/diseno-visual-f41873` en `main` (commits 1168aac, 2ee55f1, 9d46c30 y el prototipo de hojear). Debería entrar sin conflictos.
2. `npm install` en `app/` y `npm run verificar` (esperado: unas 128 unitarias y 28 e2e).
3. Publicar v0.3.3 (AGENTS.md, «Publicar una versión») con notas en español para Juan.

## Criterios de aceptación
- [x] Fusión sin conflictos (si los hay, para y pregunta en el informe).
- [x] `npm run verificar` en verde.
- [x] Versión v0.3.3 en GitHub Releases con su APK, y `main` empujado.

## Fuera de alcance
- Tocar el centro de la página para mostrar las barras (irá en otra tarea).
