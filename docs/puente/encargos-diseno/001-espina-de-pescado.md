# Encargo de diseño 001 · La espina de pescado

Para: la sesión de diseño (Claude). De: la sesión de planeación. Fecha: 2026-12-18.
Estado: pendiente

## Por qué importa
Juan la considera **uno de los mayores aportes de valor de MI lector**. Tiene que ser bella y propia, dentro de la
dirección «Ficha» (`docs/diseno.md`), y que no se vea hecha por una IA. Vale más un prototipo menos y mejor pensado.

## Qué es
La especificación §8.3, «2.3 Encontrar y recuperar», punto C, y §2.2.1.
- El libro es la espina dorsal, los capítulos son las vértebras y cada marca es una espina que termina en una fichita.
- Se entra desde el **cajón del libro** (tarea 003 de Codex), con el botón «Ver como espina». No se entra directo.
- **Siempre horizontal**, también en el teléfono: obliga a girarlo. Diseña para:
  - un teléfono horizontal de ~844 × 390;
  - una tablet horizontal de ~1280 × 800;
  - el PC.
- Tocar una fichita salta al pasaje con su nota abierta. Saltar no cuenta como leer: está «← Volver a donde ibas».

## Qué tiene que integrar (todo lo que hoy existe)
- **Subrayado sin nota**: lo más abundante. Juan subraya mucho sin anotar.
- **Subrayado con nota.**
- **Nota al margen**: sin cita, en un punto.
- **Nota de capítulo**: pertenece a la vértebra entera.
- **Marcador**, sin nota y con nota.
- **Cuaderno del libro**: entradas sin posición, que son del libro entero. Juan sugiere un lugar propio, como la
  cabeza del pez.
- El **color** de cada marca (la paleta libre del libro) y su **estilo**: fondo, línea u ondulado.
- **«Estás aquí»**: la posición actual.
- El largo de cada capítulo, proporcional a su extensión.

## El problema difícil: la densidad
Datos de prueba realistas, para que el prototipo no engañe:
- 24 capítulos de largos desiguales;
- ~300 subrayados (algunos capítulos con 40 y otros con 0);
- 40 notas, 15 marcadores y 8 entradas de cuaderno.

¿Cómo se ve un capítulo con 40 marcas sin volverse una mancha? Puede agrupar, ampliar con el pellizco o desplegar la
vértebra. Propón una solución.

## Entregables
1. **Dos o tres direcciones** como prototipos HTML en `diseno/prototipos/`, con los datos densos. Cada una se ve en
   teléfono horizontal y en tablet.
2. En cada una: el estado normal, un capítulo denso abierto, el libro sin marcas y un teléfono vertical (la invitación a
   girarlo, o la espina girada 90°).
3. Una nota corta por dirección: qué gana y qué cuesta construirla.

Juan elige una. Después la sesión de planeación crea la tarea para que Codex la implemente fielmente, sobre los datos
de `construirMapa` (tarea 003). Al final, diseño la pule.

## Fuera de este encargo
Vestir el cajón del libro, la regla, la lupa y la ficha del libro. Se hará cuando Codex entregue su marcado (tareas
003, 007 y 008).
