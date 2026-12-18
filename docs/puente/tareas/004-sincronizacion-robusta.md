# 004 · Sincronización robusta: aislar fallos y espaciar envíos

Estado: revisada (Claude leyó el informe el 2026-12-17; código sin revisar en detalle)
Rama: codex/drive-sincronizacion (seguir sobre ella; es la base de esta tarea)
Integrar: no (Juan decide después de la prueba real en PC y tablet)
Publicar: no

## Objetivo
Que un problema puntual no frene toda la sincronización. Hoy basta un archivo raro en Drive o un libro
que no sube para que ningún cambio viaje. También hay que dejar de sincronizar en cada paso de página.
Son las tres correcciones de la revisión de Claude a las fases 3 y 4, antes de la prueba real de la v0.4.

## Contexto
- Tus informes [motor-sincronizacion](../informes/motor-sincronizacion.md) y [drive-sincronizacion](../informes/drive-sincronizacion.md).
  Claude revisó el código el 2026-12-17 y lo aprobó en lo general. Lo que funciona bien se queda igual:
  la cola con marcas transaccionales, escribir solo en archivos propios, la cuenta atada a la biblioteca,
  la verificación por huella, la elección explícita de versiones y la renovación única del token.
- Archivos: `app/src/sincronizar-drive.ts` (`actualizarCopias`, `sincronizarDrive`), `app/src/core/archivos-sync.ts`
  (`leerCopia`, `planificarSincronizacion`), `app/src/panel-drive.ts` (avisos y temporizadores),
  `app/src/cola-sync.ts` (`encolar`, `avisar`), `app/src/almacen.ts`.
- Principio que se mantiene: **nunca escribir sobre lo que no se pudo leer bien.** Lo que cambia es el alcance del
  freno: hoy detiene el ciclo entero y debe detener **solo la ruta afectada**.
- Casos que van a ocurrir seguro:
  1. Un dispositivo se actualiza y otro no, así que llegan archivos con un `schemaVersion` mayor.
  2. En la fase 5, Claude escribirá `notas/{libroId}/claude.json`. Un campo mal formado allí no puede
     frenar todos los dispositivos.

## Qué hacer

### 1. Aislar los fallos por archivo (hoy un solo archivo detiene todo)
Distinguir los **archivos ajenos** (de otro dispositivo o de Claude) del **archivo propio**, es decir, la ruta que
escribe este dispositivo.

- **Archivo ajeno inválido o ilegible:** se salta en este ciclo. Esto incluye registros que no validan, un JSON
  roto, una ruta que no coincide o un error al leerlo.
  - Si `estado-sync` guarda una copia buena anterior de esa ruta, se sigue usando, para que sus notas no
    desaparezcan de la vista.
  - Se registra un aviso con la ruta y el motivo.
  - El resto del ciclo continúa.
- **Archivo ajeno con `schemaVersion` mayor que la de esta app:** igual que el caso anterior, pero con un aviso
  claro: «Otro dispositivo usa una versión más nueva de MI lector. Actualiza esta app para recibir sus cambios.»
  Si se conoce el nombre del equipo (en `dispositivos/`), el aviso lo dice.
- **Archivo propio inválido o incompatible:** no se escribe en esa ruta. Sus pendientes siguen en cola y las demás
  rutas siguen sincronizando. El aviso dice que hay un archivo de este equipo que no se puede actualizar.
- **Duplicados de una misma ruta:**
  - Ajena: leer todas las copias y combinarlas. `combinarDatos` es conmutativo, así que no hace falta detenerse.
  - Propia:
    1. Combinar todas las copias y escribir el resultado en una de ellas, elegida de forma estable (la de
       `createdTime` más antiguo o el id menor).
    2. Solo después de que Drive confirme esa escritura, mandar las demás a la **papelera** (`trashed: true`,
       que es reversible). Nunca borrarlas de forma definitiva.
- **Un archivo visto antes ya no aparece en el inventario:**
  - Si es ajeno: seguir con la última copia buena guardada y dejar un aviso.
  - Si es propio: recrearlo con la copia guardada más los pendientes. Si luego aparece un duplicado, lo resuelve
    la regla anterior.
- **Se mantiene la detención de todo el ciclo** solo cuando el inventario está incompleto (`incompleteSearch`,
  paginación repetida) o falla la red o la sesión. Son errores transitorios: el siguiente ciclo reintenta.
- Los avisos se guardan con el estado y el panel los muestra en español llano. El panel sigue siendo PROVISIONAL:
  no lo rediseñes, la sesión de diseño lo vestirá.

### 2. Separar la subida de los EPUB del resto
Hoy, si `asegurarEpub` falla, se cae el ciclo entero y las notas no viajan. Por ejemplo, con un EPUB grande y mala
señal, con la cabecera `Location` sin leer en el WebView o con un «Falta el archivo local».

- Primero se sincronizan los JSON: notas, progreso, días, paletas, dispositivos y las fichas que ya tienen
  `driveFileId`. Después se intentan las subidas de EPUB pendientes.
- Si un EPUB falla:
  - su ficha sigue en cola sin publicarse, porque una ficha se publica solo cuando su EPUB existe;
  - se deja un aviso: «No se pudo subir «título». Se reintentará.»;
  - el resto ya quedó confirmado.
- Las notas de un libro cuyo EPUB aún no subió **sí viajan**. El otro dispositivo las guarda y aparecen cuando
  llegue la ficha.
- Una subida larga no debe impedir que se sincronice una nota escrita mientras tanto. Basta con que ocurra en el
  ciclo siguiente: no tiene que ser en paralelo.

### 3. No sincronizar en cada paso de página
Hoy `guardarProgreso` y `guardarDiaDeLectura` avisan a la cola, lo que lanza un ciclo a los 4 s de cada página
(cuenta, inventario y dos escrituras).

- Los pendientes de `progreso` y `lecturas` **no disparan** la espera de 4 s.
- Esos pendientes salen:
  - al volver a la biblioteca o cerrar el libro;
  - al pasar la app a segundo plano (`visibilitychange` oculto);
  - con el temporizador de 3 minutos;
  - con «Sincronizar ahora»;
  - junto con cualquier ciclo que disparen otros cambios.
- Las notas, la biblioteca y las paletas siguen saliendo a los 4 s, como ahora.

## Criterios de aceptación
- [x] Un archivo ajeno inválido, incompatible o desaparecido no impide subir una nota nueva ni recibir las de los
      demás. El panel lo avisa.
- [x] Un `schemaVersion` mayor muestra el aviso de actualizar la app.
- [x] Un archivo propio inválido bloquea solo su ruta y sus pendientes se conservan.
- [x] Un duplicado ajeno se combina. Un duplicado propio se combina, queda uno y los demás se guardan como
      respaldos reversibles tras verificar la escritura, según la aclaración final de Claude.
- [x] Un EPUB que falla al subir no impide que viajen las notas. Su ficha queda en cola y se publica cuando
      el EPUB sube.
- [x] Pasar páginas no lanza ciclos. La posición y los días llegan al salir del libro, en segundo plano o a los
      3 minutos.
- [x] Lo que ya funcionaba sigue igual. Se conservaron las pruebas y las dos expectativas que cambiaron
      por esta tarea se detallan en el [informe 004](../informes/004.md).
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias, en `sincronizar-drive.test.ts` y `core/archivos-sync.test.ts`, una por cada caso de los criterios:
  - archivo ajeno inválido;
  - `schemaVersion` mayor;
  - archivo propio inválido;
  - duplicado ajeno;
  - duplicado propio, comprobando que la papelera va después de la confirmación;
  - archivo ajeno desaparecido con copia guardada;
  - `asegurarEpub` falla y la nota llega al Drive simulado;
  - pendientes de progreso y lecturas que no programan el ciclo de 4 s, frente a los de notas, que sí.
- E2E, en `sincronizacion.spec.ts`, con el servidor simulado:
  1. Hay un archivo ajeno corrupto en el Drive simulado: el primer perfil sigue enviando una nota, el segundo la
     recibe y el panel muestra el aviso.
  2. La subida del EPUB responde 500: la nota llega igual al segundo perfil. Después, la subida funciona y la
     ficha aparece.

## Fuera de alcance
- El diseño del panel y de los avisos.
- El historial de versiones.
- Quitar un libro de todos los equipos, y una acción para volver a mostrar los libros quitados. Por ahora basta
  con volver a añadir el EPUB.
- El MCP de Claude (fase 5) y el grafo (fase 6).
- La tarea 003, que sigue pendiente aparte.

## Notas
Respuestas de Claude a las preguntas de tus informes:
- **Desempate con la misma versión:** se mantiene el orden que propusiste: borrado, luego fecha y luego orden
  estable. Cuando las variantes difieren solo en el estilo, el color o las etiquetas, el panel muestra únicamente
  el campo que cambia, no la nota entera.
- **Quitar un libro:** sigue siendo local. La baja global queda para más adelante y no se ofrece todavía.

De proceso: cuando Juan te encargue algo directamente, créale un número con `node scripts/puente.mjs nueva "…"`
y escribe el informe como `informes/NNN.md`. Así el aviso de inicio de sesión de Claude lo ve. El informe de esta
tarea va en `informes/004.md`.

**Respuesta a tu pregunta del informe 005 (2026-12-17): sí.** Como appDataFolder no tiene papelera, para un
duplicado propio no uses `trashed`. Haz esto:
1. Confirma y verifica la copia consolidada.
2. Después, renombra cada copia sobrante a `respaldos/duplicados/{ruta con / cambiado por _}.{idDrive}.json`,
   dentro de la misma carpeta oculta. Esa ruta queda fuera de la expresión `compartida`, así que el motor no la lee.
3. Nunca borres esas copias. Si después se acumulan, la limpieza será otra tarea.

Prueba: el respaldo no reaparece como duplicado en el ciclo siguiente.
