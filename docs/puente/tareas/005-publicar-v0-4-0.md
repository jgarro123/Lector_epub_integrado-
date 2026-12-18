# 005 · Publicar v0.4.0

Estado: revisada (Claude leyó el informe el 2026-12-17; la prueba real PC-tablet sigue pendiente)
Rama: codex/005-publicar-v0-4-0
Integrar: sí
Publicar: sí, v0.4.0

## Objetivo
Publicar el APK firmado de MI lector con sincronización de Google Drive para que Juan pueda actualizar sus dispositivos.

## Contexto
Encargo directo de Juan del 17 de diciembre de 2026. Publicar las fases 3 y 4 antes de abordar las correcciones que Claude registró en la tarea 004.

## Qué hacer
1. Integrar el motor y el transporte en main y ejecutar el procedimiento de publicación.
2. Comprobar versión, firma y correspondencia del APK con el adjunto en GitHub Releases.
3. Dejar el resultado en el informe del puente.

## Criterios de aceptación
- [x] La última versión de GitHub incluye el APK de Android firmado con la misma clave que la v0.3.4.
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
Vitest y Playwright en Edge con Google y GitHub simulados.

## Fuera de alcance
Las tareas 003 y 004, la prueba en dispositivos reales y el trabajo visual de Claude quedan pendientes.

## Notas
La primera activación de sincronización es explícita en el panel Drive.
