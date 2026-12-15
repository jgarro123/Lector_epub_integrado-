# Sincronización con Google Drive · Fase 4

Encargo directo de Juan · 15 de diciembre de 2026 · Rama `codex/drive-sincronizacion`

La rama parte del [motor de la fase 3](motor-sincronizacion.md) (`df490a9`). El transporte, sus pruebas y este informe se entregan juntos. La tarea 003 sigue pendiente.

## Qué hice

- **Primera conexión.** Desde la biblioteca, abrir Drive, conectar Google y pulsar **Activar sincronización**. Una sesión de la prueba de la fase 0 por sí sola no inicia subidas. La primera activación incorpora la biblioteca anterior, el progreso, los días leídos, las paletas, los marcadores y las notas, incluidas las bajas. El identificador de cuenta impide enviar la misma biblioteca a otra cuenta al reconectar. Desconectar desactiva la sincronización y conserva los datos locales.
- **Sincronización automática.** Al abrir la app, al volver al primer plano, al recuperar la conexión, cuatro segundos después del último cambio y cada tres minutos si hay pendientes. Se aplaza mientras esté abierto un editor de notas. También queda **Sincronizar ahora**. La posición leída en otro dispositivo puede actualizar la página al reabrir si el lector aún no se movió.
- **Libros.** El EPUB se reconoce por su huella, se guarda en `MI lector/Libros` y se descarga al tocar la ficha. El lector verifica la huella antes de guardar el archivo y su portada para leer sin red. También se puede aportar el mismo EPUB localmente. Quitar mantiene su alcance local y evita que la siguiente sincronización vuelva a mostrar esa ficha en ese dispositivo.
- **Persistencia.** Cada escritura guarda el cambio y su marca en una sola transacción de IndexedDB. Se leen las copias nuevas o modificadas, incluidas todas las páginas del inventario, y se escribe exclusivamente en los archivos del dispositivo. La caché, los conflictos y la confirmación de cambios se guardan juntos. Una edición hecha durante la subida conserva su marca pendiente. Un fallo de red deja la cola intacta.
- **Conflictos.** El panel permite revisar las variantes de la misma versión y elegir una, incluido confirmar un borrado. La decisión crea la versión siguiente. No hay historial de versiones anteriores.
- **Compatibilidad.** En Edge se reprodujo un porcentaje transitorio `NaN` al recuperar un EPUB. El lector espera una posición válida y cierra la vista anterior al volver a la biblioteca para evitar eventos de posición tardíos. En registros antiguos se conserva el CFI, se usa cero como porcentaje de reserva cuando falta y un día sin extremos válidos conserva sus minutos con `tramoDesconocido`. El siguiente paso válido establece un tramo nuevo.

Los puntos de entrada están en [sincronizar-drive.ts](../../../app/src/sincronizar-drive.ts), [almacen-sync.ts](../../../app/src/almacen-sync.ts) y [panel-drive.ts](../../../app/src/panel-drive.ts). Para el transporte usé la documentación de Google sobre [paginación](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list), [propiedades privadas](https://developers.google.com/workspace/drive/api/guides/search-files), [subidas](https://developers.google.com/workspace/drive/api/guides/manage-uploads) e [identificación de la cuenta](https://developers.google.com/workspace/drive/api/reference/rest/v3/about/get).

## Verificación

`npm run verificar` en `app/` pasó el detector de secretos, TypeScript, Vitest y Playwright en Edge.

```text
Test Files  18 passed (18)
     Tests  224 passed (224)
49 passed (1.3m)
```

El [recorrido de Edge](../../../app/e2e/sincronizacion.spec.ts) usa dos perfiles aislados, el EPUB de prueba y un servidor simulado. Comprueba crear una nota, activar la sincronización, reconstruir la biblioteca, descargar el EPUB al tocarlo, abrirlo de nuevo sin red, guardar otra nota y recibirla en el primer perfil tras reconectar. Un segundo recorrido comprueba el envío automático, la presentación de dos ediciones en conflicto y la publicación de la versión elegida en el Drive simulado.

## Cambios en archivos compartidos

En `app/index.html` se añadieron `#btn-sincronizar`, `#drive-detalle`, `#drive-conflictos` y `#estado-libro`. El panel permite desplazamiento vertical en pantallas bajas (PROVISIONAL). Las fichas sin archivo local llevan una flecha de descarga. No modifiqué la hoja de estilos de diseño.

## Pendiente para la prueba real con Juan y Claude

No se usaron credenciales reales ni se publicó una versión. La prueba PC y Android con la misma cuenta sigue pendiente. La integración MCP corresponde a la fase 5.

1. En un equipo con una copia anterior, activar Drive y verificar las notas anteriores y un EPUB de prueba en la carpeta visible. Repetir en el otro equipo. Verificar que no se duplica el archivo.
2. Abrir en el segundo equipo, comprobar el avance y el cuaderno, desconectarlo de internet y volver a abrir el libro. Subrayar, añadir un marcador y borrar otra marca. Reconectar y comprobar los cambios en el primero.
3. Editar una misma nota sin conexión en ambos, reconectar y comprobar la elección de versión en el panel. Comprobar también una descarga grande e interrumpida. Si se corta una subida antes de completarse, el reintento busca primero el archivo terminado y, si falta, vuelve a enviar el EPUB desde el principio.
4. Validar en el WebView real la renovación de la sesión y el acceso a la cabecera de inicio de subida. Un inventario incompleto, duplicado o incompatible detiene el ciclo para proteger las copias.

## Preguntas para Claude

¿Conviene añadir después una acción para volver a mostrar libros quitados en este equipo? Hoy se pueden volver a añadir seleccionando el mismo EPUB. ¿Qué presentación propones para las variantes de una nota cuando solo difieren en el estilo o las etiquetas?
