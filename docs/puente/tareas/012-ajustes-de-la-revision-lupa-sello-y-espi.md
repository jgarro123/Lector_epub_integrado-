# 012 · Ajustes de la revisión: lupa, sello y espina

Estado: pendiente
Rama: codex/012-ajustes-revision (desde `main`)
Integrar: sí
Publicar: no
Orden: antes de la 008

> **Cambio del 2026-12-21.** El punto 1 (antispoiler tras un salto) ya está hecho en la tarea 014, con otra regla: el
> límite sigue en el punto de partida mientras exista «Volver a donde ibas», también después de pasar página. No lo
> rehagas ni pruebes el segundo criterio de aceptación. Quedan los puntos 2, 3 y 4.

## Objetivo
Corregir lo que salió en la revisión del 2026-12-21 de las tareas 003, 006, 007, 009 y 011. Son cuatro ajustes
pequeños. El primero es el importante: hoy la lupa puede revelar pasajes que Juan no ha leído.

## Contexto
- `Lector.buscar` calcula «más adelante» con `fraccionActual` y `ubicacionActual()`, es decir, con la página en
  pantalla. Durante una consulta (`lecturaSuspendida`) esa página no es donde Juan va leyendo.
- Reproducido con un EPUB de 30 capítulos: con la lectura al 2 %, se salta a un resultado del capítulo 20 y se busca
  otra palabra. Aparecen a la vista 1.149 de 1.791 extractos, casi todos de capítulos sin leer.
- §8.3, «Saltar no es leer» y punto E (antispoiler).

## Qué hacer
1. **Antispoiler tras un salto.** Mientras la lectura esté suspendida, el límite es la página de donde se partió
   (`origenSalto`), con su fracción y su final de página, y no la página consultada. Vale para saltos desde la lupa, el
   cajón y la espina. También después de «Volver a donde ibas». Al pasar una página a mano, el límite vuelve a ser la
   página actual, como hasta ahora.
2. **Textos.** La interfaz habla de tú. En `pantalla-busqueda.ts`: «Escribe al menos dos letras.» y «Vuelve a
   intentarlo.». Usa también el tuteo en las notas de las próximas versiones.
3. **Sello de Drive.** Si nunca se ha activado la sincronización, «Sin conexión» parece un fallo de internet. Añade el
   estado `sin-activar`, con el texto «Activar Drive». «Sin conexión» queda solo para la falta de red.
4. **Espina, comienzo del libro.** Con la lectura cerca del 0 %, la tarjeta del cuaderno tapa parte del sello «Estás
   aquí». Se ve a 1133 × 744 con el libro al 1 %. El sello debe leerse entero.

## Criterios de aceptación
- [ ] Con la lectura en el capítulo 1 y tras saltar a otro posterior, una búsqueda nueva mantiene tapados todos los
      resultados posteriores a la página de partida.
- [ ] Al pasar una página a mano después del salto, el límite es la página nueva.
- [ ] El sello distingue «Activar Drive» de «Sin conexión».
- [ ] «Estás aquí» no se solapa con la tarjeta del cuaderno en 1133 × 744 ni en 844 × 390.
- [ ] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias: `estadoSello` con el estado nuevo, con red y sin ella.
- E2E:
  1. En `busqueda.spec.ts`: saltar a un capítulo posterior, buscar otra palabra y comprobar los tapados. Repetir con un
     salto desde el cajón y después de pasar una página.
  2. En `espina.spec.ts`: los rectángulos del sello y de la tarjeta no se intersecan al comienzo del libro.

## Fuera de alcance
- El acabado visual, que es de la sesión de diseño.
- Limitar el número de resultados. Se midió con una novela de 150.000 palabras y no hace falta: 12.428 coincidencias de
  «de» tardaron 1,6 s en el PC, y 10,4 s con el procesador frenado cuatro veces, con pausas de hasta 0,65 s.
