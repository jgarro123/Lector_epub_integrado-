# Motor de sincronización · Fase 3

Encargo directo de Juan · 15 de diciembre de 2026 · Rama `codex/motor-sincronizacion`

Juan dio prioridad al motor sobre la tarea 003, que sigue pendiente. El alcance viene de la [especificación](../../especificacion.md) (§5, §8 y §8.3) y de las pestañas 6 y 7 del esquema. La implementación y las pruebas se entregan con este informe en la misma rama.

## Qué hice

- [sincronizacion.ts](../../../app/src/core/sincronizacion.ts) combina en memoria las fichas por huella del EPUB, la última posición leída por libro, las notas por identificador y versión, los días por libro, fecha local y dispositivo, las paletas y los nombres de los equipos. Repetir un día de lectura conserva el acumulado más reciente. La portada y el EPUB quedan fuera del JSON.
- [archivos-sync.ts](../../../app/src/core/archivos-sync.ts) decide qué descargar según `modifiedTime` por identificador de Drive. Valida cada ruta, la versión del esquema y sus registros antes de planear escrituras. El archivo incluye `tipo`, `registros`, `schemaVersion`, `dispositivoId`, `escritoEn` y, para las notas, `libroId`. Conserva campos desconocidos del esquema compatible. Ante un archivo incompatible o dos copias distintas de la misma ruta se detiene antes de escribir.
- Cada equipo escribe en su propia ruta. Cuando alguien edita desde el PC una nota creada en la tablet, el archivo es del PC y la nota conserva la tablet como origen y su fecha de creación. Sigue la misma regla si la creó Claude. Los borrados viajan con su versión.
- En una misma versión con contenidos diferentes, el motor devuelve la nota elegida y las alternativas en `datos.conflictos`. Primero se respeta el borrado, luego la fecha de edición y por último un orden estable entre JSON. Si escribir en una misma ruta destruiría una variante, esa ruta queda en `bloqueadas`. Las demás pueden continuar. Una versión superior resuelve el empate. Seguí §8.3 en cuanto a aplazar el historial de versiones anteriores.

## Verificación

`npm run verificar` en `app/` pasó el detector de secretos, TypeScript, Vitest y Playwright con Edge.

```text
Test Files  16 passed (16)
     Tests  204 passed (204)
47 passed (1.1m)
```

Las 65 pruebas nuevas incluyen una reinstalación desde cero, ediciones sin conexión, reintentos, propagación de borrados lógicos, subrayados entre capítulos, marcadores, cuaderno, respuesta de Claude, cambios de zona horaria y archivos inválidos. Los equipos y el almacenamiento compartido se simulan en memoria.

## Cambios en archivos compartidos

Sin cambios en la interfaz, los estilos, IndexedDB, el inicio de sesión o los archivos de planificación. La rama no cambia la versión instalada.

## Pendiente para la fase 4

1. Conectar el transporte. Listar todas las páginas de Drive (hoy `buscar` pide hasta 100 archivos), guardar las copias por archivo y su `modifiedTime` y descargar los EPUB bajo demanda.
2. Entregar a `planificarSincronizacion` las copias vigentes, incluidas las que no cambiaron, y únicamente las altas, ediciones y bajas locales aún sin confirmar en `pendientes`. En una instalación vacía se empieza sin fechas vistas. Mantener las bajas al consultar IndexedDB.
3. Persistir la vista, los conflictos y la caché de forma transaccional. Conservar los pendientes bloqueados, fallidos o editados durante la subida. Confirmar solo lo que Drive guardó. Probar PC y tablet reales antes de publicar la v0.4. El grafo corresponde a la fase 6.

## Preguntas para Claude

- ¿Mantenemos el desempate propuesto para la misma versión y cómo presentamos las dos variantes para que Juan pueda resolverlas?
- Al quitar un libro, ¿conservamos la operación local actual y ofrecemos otra acción explícita para retirarlo de todos los equipos? El motor admite la baja explícita de la ficha y conserva notas y días. No interpreta la ausencia local como borrado global.
