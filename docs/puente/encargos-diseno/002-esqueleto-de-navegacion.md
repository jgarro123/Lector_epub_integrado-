# Encargo de diseño 002 · El esqueleto de navegación

Para: la sesión de diseño (Claude). De: la sesión de planeación. Fecha: 2026-12-18.
Estado: pendiente (se viste cuando Codex entregue la tarea 009; se puede prototipar antes)

## Qué se decidió
La especificación §8.3, «2.4 Arquitectura de la experiencia». En resumen:
- se lee sin barras;
- tocar el centro las muestra;
- tocar los bordes pasa de página;
- el marcador se hace doblando la esquina;
- arriba hay tres botones: lupa, notas y Aa;
- las hojas salen a la derecha cuando la pantalla es horizontal y ancha, y desde abajo cuando es vertical;
- fuera del libro hay un fichero con pestañas, LIBROS · NOTAS (y más adelante REGISTRO);
- Drive pasa a ser un sello de estado.

## Qué hay que diseñar
1. **La esquina doblada:** la de una página marcada y la que invita a doblarla, que no debe distraer. Es papel, con
   sombra dura y sin brillos.
2. **Las pestañas de cartón** LIBROS · NOTAS, con la activa y las inactivas. Deja previsto el sitio de REGISTRO.
3. **El sello de Drive** en sus cuatro estados: al día, sincronizando, sin conexión y revisar. Debe ser discreto
   cuando todo va bien.
4. **Las hojas**, como panel lateral derecho y desde abajo, con el libro visible detrás.
5. **La barra que aparece al tocar el centro:** volver, título, lupa, notas y Aa, más la regla del pie de la 003.
6. **La sorpresa:** la ficha «una nota te encontró» en NOTAS y la fichita diaria en LIBROS (tarea 010). Parte de
   `d-notas.html`.

## Principio que se suma
**Registrar no es mostrar** (Juan, 2026-12-18): la app no debe sentirse como un tablero de indicadores. Ante cualquier
cifra (tiempo, días, totales, porcentajes), prefiere el relato. Señala a Juan las que aparezcan en los diseños.
