# 007 · Lupa: buscar en el libro

Estado: revisada (Claude, 2026-12-21: funciona; el antispoiler tras un salto se corrige en la 012)
Rama: codex/007-lupa (desde la rama de la 003, porque reutiliza su «saltar no es leer»)
Integrar: sí
Publicar: no
Orden: 006 → 009 → 003 → 011 → 007 → 008 → 010 (actualizado el 2026-12-18)

## Objetivo
Una lupa en la barra de lectura para buscar palabras, frases y nombres dentro del libro. Juan la considera
**fundamental**.

## Contexto
- La especificación §8.3, «2.3 Encontrar y recuperar», puntos A y E.
- foliate ya busca: mira `search(opts)` y `clearSearch()` en `node_modules/foliate-js/view.js` y `search.js`. Tiene
  opciones para las tildes y las mayúsculas, devuelve resultados por sección con su CFI y su extracto, y dibuja la
  coincidencia con el overlayer. **No construyas un índice propio.**
- El «saltar no es leer» y el botón «Volver a donde ibas» llegan con la 003: reutilízalos.

## Qué hacer
1. **El botón.** `button#btn-buscar.accion-lector`, con un icono de lupa, en la barra de lectura junto a las notas.
2. **La hoja.** `section#hoja-busqueda.hoja`, con:
   - `input#texto-busqueda[type=search]`;
   - `#resumen-busqueda` («23 coincidencias en 7 capítulos», o «Sin resultados»);
   - `#btn-cerrar-busqueda`;
   - `ol#resultados-busqueda`, agrupado por capítulo: `li.grupo-busqueda[data-capitulo]` > `h3` + `ol` >
     `li.resultado-busqueda[data-cfi]` > `button` con el extracto y la coincidencia en `<mark>`.
3. **Cómo busca:**
   - sin distinguir mayúsculas ni tildes;
   - acepta partes de palabras;
   - busca tras una pausa al escribir (~300 ms) o con Enter, a partir de 2 letras;
   - muestra los resultados a medida que llegan, con un indicador de «buscando…»;
   - una búsqueda nueva cancela la anterior.
4. **Antispoiler:** si un resultado está **después de la posición actual**, se ve su capítulo pero el extracto queda
   tapado (`.resultado-busqueda[data-adelante]`) hasta tocarlo una vez. El segundo toque da el salto.
5. **Tocar un resultado:**
   - cierra la hoja y **salta** sin guardar la posición (reutiliza la 003);
   - resalta la coincidencia;
   - muestra una barra pequeña `#navegar-busqueda` con «‹ 3 de 23 ›», que lleva a la coincidencia anterior o a la
     siguiente sin volver a la lista, más «Lista» y «×».
6. **Cerrar la búsqueda** limpia el resaltado (`clearSearch`). Si no se pasó página, sigue a mano «Volver a donde ibas».
7. **Se recuerda la última búsqueda** del libro mientras está abierto. No se guarda en IndexedDB.
8. **Estilo** funcional y mínimo, en el bloque PROVISIONAL. La sesión de diseño lo viste.

## Criterios de aceptación
- [x] «arbol» encuentra «Árbol» y «ÁRBOL». Una frase de varias palabras encuentra su pasaje.
- [x] Resultados agrupados por capítulo, con el total. Los que están más adelante aparecen tapados hasta tocarlos.
- [x] Saltar a un resultado no cambia la posición guardada ni los días. «Volver a donde ibas» funciona.
- [x] Las flechas recorren las coincidencias en orden.
- [x] Funciona en el celular horizontal y en la tablet sin tapar el libro de forma permanente.
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias:
  - la agrupación por capítulo;
  - la marca «más adelante» según la fracción y la posición actual;
  - la cancelación de una búsqueda anterior, con un generador simulado.
- E2E (`e2e/busqueda.spec.ts`, con `prueba.epub`):
  1. Buscar una palabra con tilde escrita sin ella.
  2. Ver el total y los grupos.
  3. Comprobar que un resultado más adelante está tapado.
  4. Saltar, ir a la siguiente coincidencia con la flecha y comprobar el progreso guardado intacto.
  5. Volver a donde iba.

## Fuera de alcance
- Tolerar errores de escritura (búsqueda difusa).
- Buscar en varios libros a la vez.
- Buscar dentro de las notas: eso ya está en el cajón (003).
