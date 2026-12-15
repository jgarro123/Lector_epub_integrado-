# Selección de texto y marcadores de página

Encargo directo de Juan · 14 de diciembre de 2026 · `codex/barra-lectura`

## Interacción y marcado compartido

- En vertical, `#barra-seleccion` ocupa el espacio del pie. El pie conserva su altura para no mover ni repaginar el libro. En pantallas estrechas se ven los cinco colores, Nota y los tres puntos. `#btn-mas-seleccion` cambia la fila a `#opciones-seleccion`, con vuelta, estilos, Al margen y color personalizado. Elegir estilo devuelve la paleta con una muestra del trazo.
- En modo compacto, sin pie reservado, `.arriba` lleva las herramientas al borde opuesto a la manija activa. La posición incluye el desplazamiento del documento de Foliate. El menú de selección nativo lo controla Android.
- En `#menu-notas`, `#btn-marcar-pagina` guarda el lugar al instante. La cinta de `#btn-notas.pagina-marcada` indica que ya está guardado y la opción cambia a Editar marcador. Durante cinco segundos `#btn-anotar-marcador` ofrece añadir una nota desde el pie sin interrumpir la lectura.
- `#btn-marcadores` abre `#hoja-marcadores`. En `#lista-marcadores`, tocar el texto lleva a la posición. El botón contiguo añade o edita la nota en `#globo-nota[data-tipo="marcador"]`. Vaciarla conserva el marcador. Quitar marcador requiere dos toques.

## Datos para las próximas tareas

`marcador` es un tipo de `Nota` sin color ni estilo. Se incluye en `notasDe` y usa el mismo guardado local, versiones y borrado lógico. Al construir futuras vistas o migraciones, conviene distinguirlo de los pasajes que Foliate dibuja en el libro.

El CFI apunta al inicio visible, con un fragmento breve, capítulo y fracción de referencia. La búsqueda por rango incluye el inicio y excluye el final para no marcar también la página anterior. Si la letra cambia y coinciden dos marcadores en pantalla, los dos se conservan en la lista. La búsqueda y el alta comparten una transacción por libro, tipo y CFI.

## Verificación

`npm run verificar` pasó con el detector de secretos, TypeScript, 139 pruebas unitarias y 41 de extremo a extremo en Edge.

Se probaron los controles táctiles desde 320 px de ancho, la última línea, el arrastre inverso en horizontal, la reapertura, la edición y la vuelta al texto tras cambiar la letra. Falta la comprobación con las manijas y el menú nativo en Android físico. No se solicitó publicación en esta iteración.
