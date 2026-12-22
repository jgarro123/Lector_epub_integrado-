# Foto de un libro físico → subrayado

> Primera versión · 2026-12-22 · Solo Android. Pedida por Juan: con el libro de papel en la mano, fotografiar la página, señalar unas palabras y que ese pasaje quede subrayado en el EPUB.

## 1. El recorrido

1. Con un libro abierto, en la hoja de la lupa hay una **cámara** junto al campo de texto («Buscar con una foto»). Sin libro no hay lupa, y en Windows el botón no aparece. **Se busca solo en el libro abierto.**
2. Se abre la cámara del sistema. Al volver, la foto ocupa la pantalla con las palabras reconocidas señaladas.
3. Juan **pasa el dedo de la primera palabra a la última**, o toca una y luego la otra. Los dos extremos tienen un tirador para corregirlos. Con dos dedos se acerca la foto. «Repetir foto» está siempre a mano.
4. **«Buscar en el libro»:**
   - Un solo sitio, parecido y con 5 palabras o más: va directo.
   - Varios sitios, un parecido flojo o menos de 5 palabras: **los muestra para elegir**, primero los más cercanos a donde va leyendo. Nunca adivina en silencio.
   - Menos de 3 palabras: pide más.
   - Ninguno: «No encontré ese pasaje en este libro. Puede ser otra edición o traducción». La foto sigue ahí para señalar otras palabras o repetirla.
5. El pasaje queda **seleccionado en el libro, como si lo hubiera hecho con el dedo**, con dos tiradores para ajustar los bordes y la barra de siempre: color, estilo, nota, al margen. **Nada se guarda hasta que Juan elige un color o «Nota».**
6. Si no era ese sitio, se quita la selección y **«Foto»**, junto a «← Volver a donde ibas», la vuelve a mostrar.

## 2. Reglas

- **La cita es la del EPUB**, nunca lo leído en la foto. Es un subrayado normal: mismos datos, sin tipo ni campos nuevos.
- **Saltar no es leer:** ir al pasaje no mueve el avance ni cuenta como día de lectura, y deja «Volver».
- **La foto no se guarda ni se sincroniza.** El archivo se borra en cuanto se lee; la imagen queda solo en la memoria y se suelta al guardar el subrayado, al volver, al pasar página o al cerrar el libro.
- **No se mezclan páginas:** las palabras se agrupan por columna y la selección no sale de la columna donde empezó.
- **Sin spoilers:** en la lista, los sitios que están más allá de donde va leyendo muestran solo el capítulo y las palabras buscadas, sin lo que las rodea.
- La lupa sigue igual.

## 3. Cómo funciona

| Pieza | Dónde | Qué hace |
|---|---|---|
| Cámara y lectura | `FotoPlugin.kt`, `src/camara.ts` | Abre la cámara del sistema, lee la foto en el aparato y devuelve la imagen y las palabras con su posición |
| Orden de las palabras | `src/core/foto.ts` | Columnas, renglones partidos por la curva, palabras cortadas con guion |
| Búsqueda | `src/core/pasaje.ts` | Encuentra el pasaje aunque haya letras mal leídas |
| Texto del libro | `src/texto-libro.ts`, `src/lector.ts` | Prepara el texto sección a sección y convierte el resultado en un sitio del EPUB |
| Pantalla | `src/pantalla-foto.ts`, `src/tiradores.ts` | La foto, la lista y los tiradores del libro |

### La cámara

- Es la del sistema (`ACTION_IMAGE_CAPTURE`) con el `FileProvider` del manifiesto. **MI lector no pide permiso de cámara, y no debe declararlo:** si se declara y no se concede, Android rechaza esta forma de pedir la foto.
- **Android puede cerrar MI lector mientras la cámara está abierta.** Antes de abrirla se anota el libro. Al arrancar de nuevo se reabre ese libro donde iba y se recupera la foto, si se tomó hace menos de una hora.
- Una foto con el teléfono plano sobre el libro puede salir girada: si los renglones están de lado, se endereza y se vuelve a leer.

### El lector de fotos: ML Kit

- `com.google.mlkit:text-recognition:16.0.1`, con el modelo latino **incluido en la app**: funciona sin internet desde el primer uso. **El APK pasa de 13,8 a 33,5 MB:** lleva la biblioteca para dos arquitecturas y sin comprimir, como el resto de las de la app. Comprimidas bajarían la descarga a unos 20 MB, a cambio de ocupar más una vez instalada.
- **Privacidad.** La foto y el texto no salen del aparato. El complemento sí envía a Google datos técnicos de uso: modelo del aparato y versión de Android, nombre y versión de la app, un identificador de la instalación, tiempos, tamaños y errores. **Google no documenta ninguna forma de apagarlo** (consultado el 2026-12-22 en [datos que recopila](https://developers.google.com/ml-kit/android-data-disclosure), [condiciones](https://developers.google.com/ml-kit/terms) y [problemas conocidos](https://developers.google.com/ml-kit/known-issues)). Las condiciones piden avisar a quien usa la app: está en `docs/privacidad.html`.
- La alternativa sin envío de datos es Tesseract. Si se cambia, solo cambia `FotoPlugin.kt`.

### La búsqueda

Compara sin espacios, tildes, mayúsculas ni signos. Así no importan las palabras partidas o pegadas.

1. Recorre el libro y puntúa los sitios que comparten grupos de 4 letras con lo leído, dando más peso a los grupos raros. No hace falta un índice: basta una pasada.
2. En los mejores sitios alinea letra a letra. Perder un trozo seguido de la foto (la curva del lomo) cuesta poco. **El pasaje solo puede empezar y terminar donde empieza y termina una palabra**, y eso fija los bordes aunque la primera o la última se hayan leído mal.

El texto se prepara la primera vez que se usa, sección a sección para no congelar la pantalla, y se olvida al cerrar el libro.

### Los tiradores del libro

Una selección hecha por código no muestra las manijas de Android: Chromium solo las enseña cuando la selección nace de un toque. **Por eso la app dibuja dos propias**, que solo salen con un pasaje propuesto. Mueven los bordes palabra por palabra. Para seguir en otra página sirve el botón de siempre de la barra.

## 4. Lo que se midió

En el PC, con el lector de texto de Windows (no con ML Kit), 30 páginas simuladas y una foto real de una página curvada, escondida entre 657.000 palabras:

| Foto real | 5 palabras | 8 | 15 | 30 |
|---|---|---|---|---|
| Va directo, con los bordes exactos | 92 % | 99 % | 97 % | 99 % |
| Va directo y falla un borde | 1 % | 0 % | 1 % | 1 % |
| Pregunta entre varios, con el bueno en la lista | 7 % | 1 % | 1 % | 0 % |
| Sitio equivocado | 0 % | 0 % | 0 % | 0 % |

Con 3 o 4 palabras siempre pregunta, y el bueno está en la lista el 90 % y el 96 % de las veces.

- **Pasajes que no están en el libro** (unos 900 intentos): nunca fue directo a ninguno. Con 3 o 4 palabras puede ofrecer frases parecidas para elegir; con 8 o más, nada.
- En las fotos simuladas malas fallan más los bordes: hasta un 12 % con 30 palabras. Para eso están los tiradores.
- Tarda unos 0,1 s en ese texto gigante, en el PC.
- Estas cifras solo cuentan selecciones cuyos extremos se pueden identificar en la página.

## 5. Lo que falta comprobar

1. **ML Kit con una foto real en el celular y la tablet.** El APK compila, conserva sus clases y no pide permiso de cámara, pero no había emulador ni aparato conectado para usarlo. Es lo primero que debe probar Juan.
2. La vuelta de la cámara cuando Android cierra la app.
3. Los tiradores con el dedo dentro del WebView de Android, y que no aparezcan a la vez las manijas del sistema.
4. Si la edición de papel coincide con el EPUB. Otra traducción no se puede encontrar así.

## 6. Fuera de esta versión

Windows, elegir una foto de la galería, buscar en toda la biblioteca, y pasajes que siguen en otra página del papel.
