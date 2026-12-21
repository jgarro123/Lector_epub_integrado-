# 006 · Libros en todos los dispositivos (descarga automática)

Estado: revisada (Claude, 2026-12-21: informe y cola de descargas leídos; prueba real PC-tablet pendiente)
Rama: codex/006-libros-en-todos (desde `codex/drive-sincronizacion`, que ya tiene la 004)
Integrar: no (Juan decide cuándo integrar 004 y 006 juntas)
Publicar: no
Orden: 006 → 009 → 003 → 011 → 007 → 008 → 010 (actualizado el 2026-12-18)

## Objetivo
Axioma de Juan: **si hay un libro nuevo en la biblioteca, todos los dispositivos lo descargan solos y lo tienen en
local.** No se toca la portada para descargarlo. Hoy hay que tocarla, y eso a Juan no le gusta.

## Contexto
- La especificación §8.3, «2.3 Encontrar y recuperar», punto H.
- Ya existe:
  - `abrirDesdeDrive` y `guardarDescarga` en `sincronizar-drive.ts` y `almacen-sync.ts`, con la verificación por huella;
  - la flecha de descarga en las fichas sin archivo local;
  - las claves `quitado:{libroId}`;
  - `archivosLocales()`.
- La 004 dejó los avisos en `estado-sync` y los EPUB después de los JSON. Sigue esos patrones.

## Qué hacer
1. **La cola de descargas.** Después de cada ciclo de sincronización confirmado, se calcula qué falta descargar:
   - las fichas vivas que tienen `driveFileId`;
   - que no tienen archivo local;
   - y que no están quitadas en este dispositivo.
2. **Descargar de uno en uno**, en segundo plano. Cada EPUB:
   1. comprueba la huella;
   2. guarda el archivo y la portada con `guardarDescarga`;
   3. refresca la tarjeta de la biblioteca.

   La descarga **no** encola una alta de biblioteca, igual que hoy.
3. **Con cualquier conexión**, también con datos móviles: lo decidió Juan. No preguntes.
4. **Fallos:**
   - un error de red o de Drive deja el libro en la lista y se reintenta en el ciclo siguiente, sin bloquear la
     sincronización de notas;
   - una huella que no coincide deja un aviso y no se reintenta en bucle;
   - **sin espacio** (`QuotaExceededError`) avisa «No hay espacio para descargar «título»» y detiene la cola hasta el
     siguiente arranque.
5. **Prioridad:** tocar un libro que aún no llegó lo pone primero en la cola y lo abre en cuanto baja, como hoy.
6. **Estado visible en la tarjeta**, con marcado provisional: `[data-descarga="pendiente|descargando|error"]`.
   La flecha actual pasa a ser solo un indicador de estado, no un botón obligatorio.
7. **Quitar sigue siendo local:** un libro quitado aquí no se vuelve a descargar. Volver a añadir el mismo EPUB lo
   recupera, como hoy.
8. **Al activar la sincronización por primera vez** en un dispositivo nuevo, la cola descarga toda la biblioteca.
9. **No descargar mientras la app está en segundo plano.** Al volver al primer plano, la cola sigue.

## Criterios de aceptación
- [x] Un libro añadido en el dispositivo A aparece descargado en B tras sincronizar, sin tocar nada.
- [x] Un fallo de red en una descarga no frena la sincronización de notas y se reintenta.
- [x] Sin espacio, se muestra el aviso y se detiene la cola. Una huella errónea no entra en bucle.
- [x] Un libro quitado en B no se descarga en B.
- [x] Tocar un libro pendiente lo adelanta y lo abre.
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias:
  - el cálculo de la lista de descargas (vivas, con `driveFileId`, sin archivo, no quitadas);
  - el orden y la prioridad;
  - el reintento después de un fallo;
  - la huella errónea;
  - la cuota agotada.
- E2E (`sincronizacion.spec.ts`), con dos perfiles y el Drive simulado:
  1. A añade un libro y sincroniza.
  2. B sincroniza y el libro queda con archivo local **sin tocarlo**.
  3. B se queda sin red y lo abre.
  4. Variante: la primera descarga responde 500 y la segunda funciona.

## Fuera de alcance
- Quitar de todos los dispositivos.
- Liberar espacio automáticamente.
- Una preferencia «solo con wifi»: Juan dijo «sin importar qué».

## Notas
- Si encuentras un motivo técnico fuerte para pedir algún límite (tamaño, batería), anótalo en el informe como
  pregunta. No lo implementes por tu cuenta.
