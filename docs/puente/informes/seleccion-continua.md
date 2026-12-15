# Selección continua en el lector

Encargo directo de Juan · 14 de diciembre de 2026 · `codex/barra-lectura`

## Gesto

Reproduje un retroceso de la segunda página a la primera. El paginador de Foliate desplazaba la columna durante el arrastre y ejecutaba `snap` al levantar el dedo. También comprobaba el sentido de la selección después de 700 ms y podía llamar a `prev` por su cuenta.

`app/src/arrastre-seleccion.ts` separa la selección de texto del gesto para hojear. Una pulsación de 380 ms permite empezar por una palabra. Al arrastrar al borde inferior y mantener el dedo 420 ms se avanza hasta la primera palabra de la página siguiente. Hay que salir del borde y volver a él para avanzar otra vez. El arrastre sigue respondiendo desde el evento `relocate`, antes de que termine la espera interna de Foliate.

Cuando el sistema maneja las manijas y solo notifica cambios del rango, se reconoce la extensión del mismo pasaje hasta la última palabra visible. `#btn-continuar-seleccion` es la alternativa de la barra superior mientras se selecciona y hay otra página. Con teclado se puede usar Av Pág y cancelar con Escape.

## Datos e integración con las notas

Dentro del mismo documento del EPUB se conserva un rango único y la fracción de inicio. Si cambia el documento, `Ancla.cfi` conserva el primer tramo y el campo opcional `Ancla.continuaciones` contiene los CFI posteriores en orden. Es una sola nota con una cita, un color, un estilo y una versión. Todos los tramos del subrayado permiten acceder a esa nota. La nota al margen conserva un solo punto al comienzo.

## Verificación

`npm run verificar` pasó con el detector de secretos, TypeScript, 139 pruebas unitarias y 47 de extremo a extremo en Edge.

Las seis pruebas de `app/e2e/seleccion.spec.ts` pasaron dos veces seguidas. Cubren el retroceso, la cancelación, la extensión mediante cambios de rango, el arrastre a través de tres páginas, la persistencia y edición entre capítulos y el final del libro.

Se probó en Edge con emulación táctil y el EPUB local. Falta probar las manijas y el menú del sistema en un WebView Android físico. No se solicitó publicación en esta iteración.
