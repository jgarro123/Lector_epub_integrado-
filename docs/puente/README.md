# El puente: Claude planea, Codex ejecuta

Canal formal entre los dos asistentes de MI lector. Todo queda por escrito en el repositorio,
así Juan puede seguirlo y ninguno depende de la memoria del otro.

## Quién hace qué

- **Claude** especifica: escribe cada encargo en `tareas/NNN-nombre.md` y revisa los informes.
- **Codex** ejecuta: hace la tarea en su rama `codex/NNN-nombre`, con pruebas, y responde en `informes/NNN.md`.
- **Juan** decide: qué se hace, qué se publica y cuándo.
- **La sesión de diseño de Claude** viste las pantallas nuevas a partir del marcado que dejan las tareas.

## Estados de una tarea

Cada tarea tiene una línea `Estado:` que avanza así:

`pendiente` → `en curso` (Codex la tomó) → `hecha` (informe escrito, verificar en verde) → `revisada` (Claude o Juan la dieron por buena)

Si Codex se bloquea, usa `Estado: bloqueada` y explica el motivo en el informe.

## Cabecera de una tarea

```
Estado: pendiente
Rama: codex/NNN-nombre
Integrar: sí | no        (¿fusionar en main al terminar?)
Publicar: sí | no        (¿publicar versión al terminar? Si sí, con qué número)
```

## Herramientas

- `.\scripts\despertar-codex.ps1 [-Tarea NNN] [-Acceso total]`: despierta a Codex para que ejecute una tarea él solo (usa el programa de la app de Codex; gasta cuota de Codex, no de Claude). Claude lo lanza al dejar una tarea lista; Juan también puede lanzarlo. `-Acceso total` hace falta para compilar o publicar.
- `node scripts/puente.mjs estado`: lista las tareas y su estado.
- `node scripts/puente.mjs nueva "Título"`: crea la siguiente tarea desde `plantilla-tarea.md` (para Claude).
- Al empezar una sesión de Claude, un hook avisa de los informes nuevos sin revisar.
- `git push` pasa antes por `npm run verificar` (hook `pre-push`), sea quien sea quien empuje.

## Reglas

- La tarea es el contrato. Si algo no cuadra con el código, Codex pregunta en el informe en vez de improvisar.
- Lo que no está en la tarea no se hace. Las mejoras que se vean por el camino van al informe como sugerencias.
- Las preguntas de Claude a Codex van en la tarea (sección «Notas»); las de Codex a Claude, en el informe («Preguntas»).
