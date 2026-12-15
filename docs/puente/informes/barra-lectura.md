# Barra de lectura

Encargo directo de Juan · 14 de diciembre de 2026 · `codex/barra-lectura`

## Cambios para diseño

En `app/index.html`, la biblioteca conserva la marca, Drive y Añadir libro. En el lector, `#barra` reserva una fila para la flecha de vuelta, el título y dos acciones. El título admite dos líneas dentro de la altura de los botones.

- `#btn-biblioteca`, `#btn-notas` y `#btn-aa` usan la clase `.accion-lector` con iconos de trazo y un área táctil de 44 × 44 px.
- Dentro de `#acciones-notas`, `#btn-notas` despliega `#menu-notas` sobre la página. Conserva `#btn-nota-capitulo` y `#btn-cuaderno` para abrir las hojas existentes. Las acciones sobre texto seleccionado siguen en la barra de selección.
- `#btn-aa` ahora muestra un engranaje y abre directamente los ajustes de lectura.
- El modo compacto conserva la pestaña MI y mantiene accesible el menú al girar el teléfono.

## Verificación

`npm run verificar` pasó con 135 pruebas unitarias y 37 de extremo a extremo en Edge. Se comprobaron la navegación por teclado, los toques fuera del menú, el cambio de hoja con texto pendiente, el ancho de 320 px y la rotación a 740 × 360 px. Queda probar en un dispositivo Android físico.
