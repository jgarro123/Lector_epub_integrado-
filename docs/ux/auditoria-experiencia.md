# Auditoría de la experiencia de MI lector

Fecha: 2026-12-21. Código revisado: commit `04c838e` (el commit siguiente, `07197cf`, solo cambia documentos).
Trata de la lógica de uso: pasos, gestos, salidas y errores. No juzga el acabado visual, que es provisional en `main`.

## 1. Resumen en dos minutos

**La base es buena.** Leer con la página limpia, tocar el centro para ver las barras, subrayar con un toque, que las notas se guarden solas y que la lupa tape lo que no has leído funcionan bien. Eso no hay que tocarlo.

**La app falla cuando algo sale mal o cuando quieres volver.** Los cinco problemas más importantes:

1. **Una nota se puede perder con un toque.** Si una página marcada tiene una nota escrita, tocar la esquina borra las dos cosas, sin preguntar ni poder deshacer.
2. **Una nota al pie del libro te cambia de sitio.** Tocar un `[1]` me llevó al final del libro, guardó el avance como 100 % y no ofreció volver.
3. **«Volver a donde ibas» desaparece al pasar una sola página.** Si saltas a una nota vieja y lees una página más para entenderla, ya no puedes regresar.
4. **El botón Atrás de Android se sale de la app**, aunque tengas abierta una nota o el cajón. Lo leí en el código; falta confirmarlo en la tablet.
5. **No hay forma de ir a un capítulo.** No existe un índice, ni se puede mover la regla del pie para avanzar por el libro.

**Mi recomendación:** aprobar primero las propuestas 1 a 5. Ninguna añade botones a la barra de arriba. Dos de ellas (3 y 5) cambian una regla que tú decidiste, así que necesitan tu sí expreso.

## 2. Qué probé y qué no

- Recorrí la app en el navegador integrado a 390×844 (teléfono), 844×390 (teléfono girado), 1133×744 (tablet) y 1440×900 (PC), con dos libros de prueba y unas 70 notas inventadas.
- Muchos toques los hizo un script. **Ningún gesto se probó con un dedo real.**
- No conecté Drive. Ese flujo lo revisé en el código y en lo que muestra la pantalla sin conectar.
- Lo que solo resuelve un Android físico está marcado como **por comprobar en la tablet**, con una lista en la sección 7.
- «Leído en el código» significa que no lo vi ocurrir en pantalla.

## 3. Propuestas, por orden de impacto

Esfuerzo: **pequeño** (un arreglo), **mediano** (una tarea completa de Codex), **grande** (varias tareas).

| N.º | Propuesta | Esfuerzo | ¿Cambia una decisión tuya? |
|---|---|---|---|
| 1 | Ninguna nota se borra con un toque; todo borrado se puede deshacer | Mediano | No |
| 2 | Las notas al pie y los enlaces del libro no te cambian de sitio | Mediano | No, completa «saltar no es leer» |
| 3 | «Volver a donde ibas» sobrevive al pasar página | Pequeño | **Sí, en parte** |
| 4 | Atrás en Android da un paso atrás | Mediano | No |
| 5 | Índice de capítulos y regla del pie que se arrastra | Mediano | **Sí** |
| 6 | Una sola regla para cerrar | Pequeño | No |
| 7 | Las barras no se esconden solas | Pequeño | **Sí, la regla de 5 segundos** |
| 8 | El cajón muestra notas, no controles | Mediano | No |
| 9 | Mensajes claros cuando algo falla | Pequeño | No |
| 10 | El panel lateral no tapa lo que lees | Mediano | No |
| 11 | «Aa» corto, y con su nombre | Pequeño | No, recupera lo decidido |
| 12 | Drive en un solo paso | Mediano | No |
| 13 | Espina con menos botones y más fáciles de tocar | Pequeño | No |
| 14 | Comodidades de lectura | Pequeño | No |
| 15 | Menos cifras a la vista | Pequeño | No, aplica «registrar no es mostrar» |

### 1. Ninguna nota se borra con un toque

**Hecha el 2026-12-21** en la tarea 013; falta probarla en la tablet y publicarla.

- **Problema:** con una página marcada y la nota «Volver aquí para el examen», un toque en la esquina borró el marcador y la nota. Contradice lo esencial de la app: ninguna nota se pierde. Los demás borrados piden un segundo toque en 4 segundos, pero después tampoco se pueden deshacer.
- **Propuesta:**
  - la esquina solo quita un marcador **vacío**; si tiene texto, abre la nota;
  - al borrar cualquier cosa aparece un aviso breve, «Nota borrada · **Deshacer**»;
  - ese aviso reemplaza al segundo toque «¿Borrar?» en notas, capítulos y cuaderno.
- **Se quita:** la confirmación de dos toques en las notas.
- **Referencia:** Android recomienda este aviso con una acción, y Material Design sugiere «Deshacer» cuando alguien pueda querer revertir ([Android](https://developer.android.com/training/snackbar/action), [Material](https://material.io/components/snackbars)).
- **Esfuerzo:** mediano. Lo de la esquina es pequeño y debería ir primero. Las notas borradas se conservan marcadas como borradas, así que deshacer es viable.

### 2. Las notas al pie no te cambian de sitio

**Hecha el 2026-12-21** en la tarea 014.

- **Problema:** tocar `[1]` llevó a la página de notas del final. El avance pasó del 1 % al 100 %, contó como día de lectura y no apareció «Volver». Según el código, ese 100 % también viajaría a los otros dispositivos y destaparía los resultados futuros de la lupa.
- **Propuesta:**
  - *primero:* todo enlace interno se trata como un salto, con «Volver» y sin guardar avance;
  - *después:* la nota al pie se abre en una hoja pequeña sobre la página, sin moverte.
- **Esfuerzo:** la primera parte es pequeña; la hoja, mediana.

### 3. «Volver a donde ibas» sobrevive al pasar página

**Hecha el 2026-12-21** en la tarea 014. Para olvidar el camino hay una × que dice «Quedarme en esta página».

- **Problema:** salté del 1 % a una nota en el 72 %. Al pasar una página, «Volver» desapareció y quedó guardado el 72 %. Leer un poco alrededor de una nota es justo lo natural al consultarla.
- **Propuesta:** se mantiene tu regla de que pasar página cuenta como leer ahí, pero **«Volver» no se pierde**. Después de pasar la primera página deja de flotar sobre el texto y aparece junto con las barras, hasta que lo uses o lo cierres. Volver recupera también el avance anterior.
- **Contradice:** la especificación (§8.3, 2.3 A) hace que «Volver» termine con la primera página. *Razón para cambiarlo:* una página basta para perder el sitio, y el error no se puede corregir porque tampoco hay índice.
- **Alternativa más estricta:** que nada cuente hasta tocar «Seguir leyendo aquí». Protege mejor el avance, pero si olvidas tocarlo la app no recordaría lo que leíste. Por eso no la recomiendo.
- **Referencia:** Apple Books muestra una flecha para volver al lugar anterior después de un salto ([Apple](https://support.apple.com/en-mo/guide/ipad/ipadd3c9dc47/17.0/ipados)), y Kindle fija la página donde ibas mientras miras otras ([Amazon, 2016](https://press.aboutamazon.com/2016/6/amazon-announces-page-flip-a-new-way-to-hop-skim-and-jump-through-kindle-books)).
- **Esfuerzo:** pequeño. Toca la misma zona que la tarea 012: el límite de la lupa debería seguir en el punto de partida mientras «Volver» exista.

### 4. Atrás en Android da un paso atrás

**Hecha el 2026-12-21** en la tarea 014; falta probarla en la tablet.

- **Problema:** la app no atiende el botón ni el gesto Atrás. Según el código, Android la cierra o la manda al fondo aunque haya una nota abierta. La nota se guarda, pero la sensación es de haber perdido el sitio.
- **Propuesta:** Atrás cierra siempre lo último que se abrió, en este orden:
  1. la tarjeta o el capítulo abierto dentro de la espina, y luego la espina;
  2. la hoja abierta (nota, cajón, lupa, Aa, Drive);
  3. la selección de texto;
  4. la navegación entre resultados de la lupa;
  5. el libro, que vuelve a la biblioteca;
  6. en la biblioteca, sale de la app.
- **No propongo** que Atrás use «Volver a donde ibas»: sería mover el libro con un gesto que suele significar cerrar.
- **Esfuerzo:** mediano. Tauri ofrece el aviso del botón Atrás, así que se puede hacer.

### 5. Índice y regla del pie que se arrastra

**Hecha el 2026-12-21** en la tarea 014. Si te alejas de la regla antes de soltar, el arrastre se cancela.

- **Problema:** no se puede ir al capítulo 8 si no tienes una marca allí. La única forma es pasar páginas. Además, tocar la regla del pie abre lo mismo que el botón de notas: dos puertas para un cuarto, y ninguna para otro que falta.
- **Propuesta:**
  - **tocar la regla** abre la lista de capítulos, con el actual señalado;
  - **arrastrar la regla** mueve por el libro y muestra el nombre del capítulo; al soltar, salta;
  - ambos son saltos: no guardan avance y ofrecen «Volver»;
  - en la espina, el capítulo abierto ofrece «Ir al capítulo».
- **Contradice:** tu decisión de que tocar la regla abra el cajón. *Razón:* el cajón ya está a un toque en el botón de notas; el índice no está en ninguna parte. No añade botones a la barra.
- **Referencia:** Kobo tiene el índice en el menú que sale al tocar el centro ([Kobo](https://help.kobo.com/hc/en-us/articles/360017865033-Use-the-table-of-contents-on-your-Kobo-Books-app-iOS-Android)). Apple Books también lo tiene en su menú y permite arrastrar para moverse ([Apple](https://support.apple.com/en-mo/guide/ipad/ipadd3c9dc47/17.0/ipados)).
- **Esfuerzo:** mediano. Con esto, «Hojear» (pellizcar) deja de ser urgente.

### 6. Una sola regla para cerrar

**Hecha el 2026-12-21** en la tarea 014.

- **Problema:** con el cajón o la lupa abiertos, tocar la página los cierra. Con una nota, Aa, el capítulo o el cuaderno, la hoja se queda y solo cambian las barras. Drive no se cierra ni con Esc ni tocando fuera. La nota sigue abierta, con su texto viejo, al pasar página.
- **Propuesta:** **tocar la página, Esc y Atrás cierran lo que esté abierto.** Vale para todas las hojas y para Drive. Pasar página cierra la nota, que ya se guarda sola.
- **Esfuerzo:** pequeño.

### 7. Las barras no se esconden solas

**Hecha el 2026-12-21** en la tarea 014.

- **Problema:** las barras se van a los 5 segundos. Bajo el botón Aa está la esquina del marcador, así que mi toque para Aa llegó tarde y marcó la página. El mismo punto hizo dos cosas distintas.
- **Propuesta:** las barras se quedan hasta que tocas el centro o pasas página. Se quita el reloj.
- **Contradice:** el comportamiento de 5 segundos que se construyó en la tarea 009. *Razón:* tú ya controlas las barras con un toque; el reloj solo añade prisa. Si lo prefieres, el mínimo es que la esquina no responda durante un segundo después de esconderse.
- **Esfuerzo:** pequeño.

### 8. El cajón muestra notas, no controles

**Repartida.** Volver al cajón al cerrar una nota está hecho en la tarea 014. El panel «Filtrar» está en la rama de diseño, sin integrar.

- **Problema:**
  - en el teléfono, los controles ocupan 282 de 407 píxeles y se ve una nota y media;
  - cada vez que se abre olvida la búsqueda, los filtros y el lugar de la lista;
  - al cerrar una nota abierta desde el cajón no se vuelve a él, así que repasar cinco notas exige empezar cinco veces.
- **Propuesta:**
  - arriba solo la búsqueda, un botón «Filtrar» y el interruptor Lista | Espina;
  - tipos, colores y orden se guardan dentro de «Filtrar»;
  - se abre en el capítulo donde vas y, durante la sesión, recuerda filtro y posición;
  - al cerrar una nota, un capítulo o el cuaderno abiertos desde el cajón, se vuelve al cajón.
- **Esfuerzo:** mediano. Conviene hacerlo antes de la tarea 010, que reutiliza estas piezas.

### 9. Mensajes claros cuando algo falla

**Hecha el 2026-12-21** en la tarea 014.

- **Problema:** un EPUB dañado no muestra ningún mensaje. La pestaña NOTAS dice solo «Pronto», y la app puede arrancar en ella. El aviso de versión reaparece aunque lo cierres. «Quitar» no aclara qué pasa con tus notas.
- **Propuesta:**
  - «No se pudo leer *nombre del archivo*. Puede estar dañado.»;
  - esconder NOTAS hasta que llegue la tarea 010;
  - un aviso de versión cerrado no vuelve hasta la versión siguiente;
  - «Quitar de este dispositivo. Tus notas se conservan.»
- **Esfuerzo:** pequeño. Lo de «Quitar» puede entrar en la tarea 008.

### 10. El panel lateral no tapa lo que lees

**Hecha el 2026-12-21** en la tarea 014.

- **Problema:** en la tablet horizontal y en el PC, el panel cubre la mitad derecha de las líneas. En el teléfono girado, la nota tapa el mismo pasaje que comentas. «Volver» también cubre texto.
- **Propuesta:** al abrir el panel, la página se corre a la izquierda sin repartir de nuevo el texto. A 1133 px la columna (unos 610) cabe en el espacio libre (unos 612). Si hay dos columnas y no caben, queda a la vista la del pasaje. En el teléfono girado, la nota ocupa el lado contrario al pasaje.
- **Esfuerzo:** mediano, con parte de la sesión de diseño.

### 11. «Aa» corto, y con su nombre

**Hecha el 2026-12-21** en la tarea 014. El icono «Aa» está en la rama de diseño, sin integrar.

- **Problema:** el botón decidido era «Aa», pero hoy es un engranaje. El panel tiene 11 secciones y 45 botones; en el teléfono hay que desplazarse más de dos pantallas del panel.
- **Propuesta:** volver al icono «Aa». A la vista quedan **Tamaño, Letra, Márgenes, Tema y Modo**. Interlineado, letras por línea, columnas, alineación, párrafos y grosor van en «Más ajustes». Nada se elimina.
- **Esfuerzo:** pequeño.

### 12. Drive en un solo paso

**Hecha el 2026-12-21** en la tarea 014; falta probarla con dos equipos reales.

- **Problema (leído en el código):** hay que conectar y luego activar la sincronización aparte. «Probar Drive» es un resto de las primeras pruebas. Al elegir entre dos versiones de una nota, el color aparece como un código (`#f2c94c`). «Desconectar» actúa sin preguntar. Si otro dispositivo va más adelante mientras lees, nada te avisa.
- **Propuesta:** un botón que conecta y activa; quitar «Probar Drive»; mostrar los colores como muestras; confirmar «Desconectar»; y un aviso «En la tablet ibas en el capítulo 9 · Ir allí», que cuenta como salto.
- **Esfuerzo:** mediano.

### 13. Espina con menos botones y más fáciles de tocar

**Hecha el 2026-12-21** en la tarea 014.

- **Problema:** «‹ Cajón» y «Lista» hacen lo mismo; «← Todo el libro» y la miniatura, también. Hay botones de 22 a 28 píxeles de alto. En el teléfono vertical, el letrero «Gira el teléfono» es permanente y tapa la tarjeta del cuaderno.
- **Propuesta:** dejar «Lista | Espina» y la miniatura, y quitar los otros dos. Zonas de toque de 48. El letrero se va solo a los pocos segundos o al tocarlo. **La espina sigue siempre horizontal.**
- **Esfuerzo:** pequeño.

### 14. Comodidades de lectura

**Hecha el 2026-12-21** en la tarea 014.

- Terminar el deslizamiento de página con una transición; hoy la página sigue el dedo y al final salta.
- La rueda del ratón pasa página en el PC; hoy no hace nada.
- «Nota» usa el último color elegido; hoy usa siempre el primero.
- Los botones pequeños llegan a una zona de toque de 48, la que recomienda [Google](https://support.google.com/accessibility/android/answer/7101858): cerrar cajón (27 de ancho), colores y estilos de la nota (30), «Quitar» (28), cerrar nota (39×32).
- **Esfuerzo:** pequeño.

### 15. Menos cifras a la vista

**En la rama de diseño**, sin integrar en `main`.

Lo señaló la sesión de diseño visual. Aplico una distinción: hay cifras que te ayudan a orientarte y otras que te miden.

- **Quitar** el total de marcas del título del cajón («(40)»): te mide y no ayuda a encontrar nada.
- **Cambiar** en la biblioteca el porcentaje por el lugar donde vas («Capítulo 4»). La línea de avance puede quedarse, sin número.
- **Dejar** el porcentaje del pie, que orienta dentro del libro y solo se ve con las barras.
- **Dejar** el número de coincidencias de la lupa, que ayuda a decidir si afinas la búsqueda, pero en texto secundario.
- **Esfuerzo:** pequeño.

### Sobre las tareas ya escritas

- **008 (biblioteca):** está cargada para una biblioteca personal. Sugiero empezar con búsqueda y orden, y esperar a tener más libros para los cuatro filtros y el filtro por autor. En la ficha, pocas cifras: «registrar no es mostrar».
- **010 (una nota te encuentra):** bien pensada. Falta decir que, tras «Leer ahí», Atrás regresa a NOTAS.
- **012 (ajustes):** sigue válida. Las propuestas 2 y 3 tocan la misma parte del código; conviene coordinarlas.
- **002 (navegación):** la estructura de fichero y barras es buena. Los cambios que pido son el oficio de la regla del pie, el reloj de las barras y la regla de cierre.

## 4. Una sola tabla de gestos

Así quedaría la app si apruebas todo. **Negrita** = cambia respecto a hoy.

| Gesto | Dónde | Qué hace |
|---|---|---|
| Tocar | Centro de la página | Muestra u oculta las barras |
| Tocar | Página con algo abierto | **Cierra lo abierto, siempre** |
| Tocar | Lados de la página | Nada, como decidiste |
| Tocar | Esquina superior derecha | Marca; desmarca si está vacía; **si tiene nota, la abre** |
| Tocar | Subrayado o punto del margen | Abre su nota |
| Tocar | Nota al pie o enlace del libro | **La muestra sin perder el sitio** |
| Tocar | Regla del pie | **Abre la lista de capítulos** |
| Tocar | Ficha, resultado, marca de la espina | Salta al pasaje, con «Volver» |
| Mantener pulsado y arrastrar | Texto | Selecciona para subrayar |
| Mantener en el borde inferior | Durante la selección | La extiende a la página siguiente |
| Deslizar a los lados | Página | Pasa página, y **cierra la nota abierta** |
| Deslizar arriba o abajo | Listas y hojas | Desplaza |
| Arrastrar | Regla del pie | **Se mueve por el libro** |
| Pellizcar | Página | Reservado para «Hojear»; hoy no hace nada |
| Atrás (Android) | Toda la app | **Cierra lo último abierto; luego libro; luego sale** |
| Esc (PC) | Toda la app | Igual que Atrás, **también en Drive**, sin salir de la app |
| ← → · RePág AvPág · Espacio | Página | Pasa página |
| **Rueda del ratón** | Página | **Pasa página** |
| N · Ctrl+F | Libro abierto | Notas · Lupa |

## 5. Recorridos completos

| Recorrido | Hoy | Veredicto |
|---|---|---|
| Abrir y seguir leyendo | Abrir la app; aparece la página donde ibas. Si saliste con la flecha, un toque más en el libro | **Bien** |
| Subrayar | Mantener y arrastrar, tocar un color | **Bien** |
| Subrayar y comentar | Mantener y arrastrar, «Nota», escribir, cerrar | **Bien**; falta recordar el color (14) |
| Reencontrar una nota y volver | Centro, notas, tocar ficha, leer, «Volver» | **Ajustar**: «Volver» se pierde (3) |
| Repasar varias notas | Reabrir el cajón y repetir filtros por cada una | **Cambiar** (8) |
| Buscar un nombre | Centro, lupa, escribir, tocar resultado, «Volver» | **Bien**; tapa lo no leído |
| Consultar una nota al pie | Un toque, sin regreso y con el avance dañado | **Cambiar** (2) |
| Ir a un capítulo | No se puede | **Cambiar** (5) |
| Empezar en otro dispositivo | Conectar, activar, esperar la descarga, abrir | **Ajustar** (12); por comprobar con dos equipos |

## 6. Inventario, superficie por superficie

Veredictos: **Bien** (no tocar), **Ajustar**, **Cambiar**. El número entre paréntesis es la propuesta. Los nombres `así` son los del código.

### 6.1 Biblioteca

| Superficie | Elementos | Veredicto |
|---|---|---|
| Primer arranque sin libros | `bienvenida` | **Bien.** Dice qué hacer. A 390 el sello «Fichero vacío» se monta sobre el texto: es asunto de diseño |
| Barra de la biblioteca | `barra`, marca | **Bien** |
| Añadir libro | `btn-abrir`, `selector` | **Ajustar** (9). Un libro se abre solo; varios quedan en la lista: bien. El archivo dañado no avisa |
| Pestañas | `pestanas`, `pestana-libros`, `pestana-notas` | **Ajustar** (9) |
| Pestaña NOTAS vacía | `vista-notas` («Pronto») | **Cambiar** (9). Un callejón que además se recuerda al reabrir |
| Lista de libros | `biblioteca`, `lista-libros`, rótulos «Leyendo ahora» y «Biblioteca» | **Bien**; el porcentaje, ajustar (15) |
| Tarjeta del libro | `libro-abrir` | **Bien.** Toda la tarjeta abre |
| Quitar libro | `libro-quitar`, dos toques en 4 segundos | **Ajustar** (9). Conserva las notas, pero no lo dice. Aquí sí mantendría la confirmación: borra el archivo |
| Libro pendiente de descarga | «Pendiente», «Descargando…», «Error de descarga» | **Bien** en el código; por comprobar con dos equipos |
| Mensajes de carga y error | `estado-libro` | **Ajustar** (9). Informa si un libro no abre, no si falla al añadirlo |
| Versión nueva | `aviso-version`, `aviso-texto`, `btn-descargar`, `btn-cerrar-aviso` | **Ajustar** (9). Reaparece siempre y ocupa el lugar de las barras al leer |

### 6.2 Página y barras

| Superficie | Elementos | Veredicto |
|---|---|---|
| Página de lectura | `zona-lectura` | **Bien.** Limpia y sin distracciones |
| Mostrar y ocultar barras | toque en el centro | **Bien** el gesto; **ajustar** el reloj de 5 segundos (7) |
| Volver a la biblioteca | `btn-biblioteca` | **Bien** |
| Título | `titulo-libro` | **Bien.** Solo informa |
| Botón de la lupa | `btn-buscar` | **Bien** |
| Botón de notas | `btn-notas` | **Bien.** Abre el cajón directamente |
| Botón de ajustes | `btn-aa` | **Ajustar** (11). Es un engranaje, no «Aa» |
| Pie de lectura | `pie`, `progreso` | **Bien** |
| Regla del pie | `regla-lectura` | **Cambiar** (5). Repite el botón de notas |
| Botones de página | `btn-anterior`, `btn-siguiente` | **Bien.** Sirven en PC y como alternativa al gesto |
| Número de versión | `version` | **Ajustar.** No ayuda a leer; estaría mejor en el panel de Drive. Prioridad baja |
| Pasar página con el dedo | deslizar | **Ajustar** (14) |
| Pasar página en PC | flechas, RePág, AvPág, Espacio | **Bien**; falta la rueda (14) |
| Esquina del marcador | `esquina-pagina` | **Cambiar** (1 y 7) |
| Añadir nota al marcador | `btn-anotar-marcador` | **Bien.** Aparece en el momento justo |
| Enlaces y notas al pie | dentro del libro | **Cambiar** (2) |
| Regreso tras un salto | `btn-volver-salto` | **Cambiar** (3 y 10). Regresa bien, pero desaparece pronto y tapa texto |
| Error al guardar notas | `error-notas` | **Cambiar**, corregido en la tarea 013. El texto era claro, pero desaparecía en unos 20 milisegundos. En la primera versión de esta auditoría lo di por bueno leyendo solo el código |

### 6.3 Selección y subrayado

| Superficie | Elementos | Veredicto |
|---|---|---|
| Seleccionar | mantener pulsado y arrastrar | **Bien** en lógica; por comprobar en la tablet |
| Barra de selección | `barra-seleccion`, `colores-seleccion` | **Bien.** Un toque subraya, y se aparta de la selección |
| Extender a otra página | `btn-continuar-seleccion`, mantener en el borde, AvPág | **Bien.** El gesto no se descubre solo, pero hay botón |
| Nota desde la selección | `btn-nota-seleccion` | **Ajustar** (14). Usa siempre el primer color |
| Más opciones | `btn-mas-seleccion`, `opciones-seleccion`, `btn-volver-colores` | **Bien.** Lo poco usado queda un nivel atrás |
| Estilos y más colores | `estilos-seleccion`, `color-amplio-seleccion` | **Bien** |
| Nota al margen | `btn-margen-seleccion` | **Bien** |
| Marcas en el texto | subrayados y puntos del margen | **Bien.** También se alcanzan con el teclado |

### 6.4 Notas

| Superficie | Elementos | Veredicto |
|---|---|---|
| Globo de la nota | `globo-nota`, `globo-cita`, `globo-contenido` | **Ajustar** (6 y 10). Queda abierto al pasar página y puede tapar el pasaje |
| Escribir | `edicion-nota`, `editor-nota` | **Bien.** Se guarda sola y lo confirma |
| Varias notas en un pasaje | `globo-navegacion`, `globo-contador`, `btn-nota-siguiente` | **Bien.** Solo aparece si hace falta |
| Color y estilo | `colores-globo`, `color-amplio-globo`, `estilos-globo` | **Ajustar** (14). Botones de 30 px |
| Borrar nota | `btn-borrar-nota` | **Ajustar** (1). Falta deshacer |
| Cerrar nota | `btn-cerrar-globo` | **Ajustar** (6 y 14) |
| Nota de capítulo | `hoja-capitulo`, `titulo-capitulo`, `editor-capitulo`, `btn-borrar-capitulo`, `btn-cerrar-capitulo` | **Ajustar** (1, 6 y 8) |
| Cuaderno | `hoja-cuaderno`, `titulo-cuaderno`, `lista-cuaderno`, `cuaderno-vacio`, `btn-nueva-entrada`, `btn-cerrar-cuaderno` | **Ajustar** (6 y 8) |
| Entrada del cuaderno | «Editar», «Cerrar entrada», tocar el texto | **Ajustar** (1). Vaciarla y cerrarla la borra; el campo lo explica, pero no se puede deshacer |

### 6.5 Cajón del libro

| Superficie | Elementos | Veredicto |
|---|---|---|
| Hoja del cajón | `hoja-cajon-libro`, `titulo-cajon-libro`, `btn-cerrar-cajon-libro` | **Cambiar** (8 y 15). La × mide 27 px de ancho |
| Acciones | `acciones-cajon`, `btn-cajon-capitulo`, `btn-cajon-cuaderno` | **Ajustar** (8). Útiles, pero deben ocupar menos |
| Búsqueda y filtros | `filtros-cajon`, `buscar-cajon`, `filtro-tipo` (4), `colores-cajon` | **Cambiar** (8). Desplazan las notas y se olvidan |
| Orden | `opciones-cajon`, `orden-cajon` | **Ajustar** (8). Puede ir dentro de «Filtrar» |
| Lista o espina | `vista-cajon`, `btn-espina` | **Bien** |
| Fichas | `lista-cajon`, `ficha-cita` | **Bien.** Un toque lleva al pasaje con la nota abierta |
| Vacío y sin resultados | `cajon-vacio`, `cajon-sin-resultados` | **Bien** |

### 6.6 Espina

| Superficie | Elementos | Veredicto |
|---|---|---|
| Vista del libro | `espina` | **Bien** en horizontal. Se entiende y se recorre |
| Barra superior | `volver-cajon` (dos veces), `volver-libro`, interruptor | **Ajustar** (13). Botones repetidos |
| Vértebras | `vertebra-zona` | **Ajustar** (5). Abren las marcas; falta «Ir al capítulo» |
| Fichitas | `fichita`, `apilada`, `pestana-cap`, tarjeta del cuaderno en la cabeza | **Bien.** Un toque salta o abre |
| Capítulo abierto | `mini`, `ficha-cita`, «Cerrar», «Ir al pasaje» | **Bien.** Permite leer antes de saltar |
| Modo «Leer» | `data-modo-cap`, `entrada` | **Bien** la idea; **ajustar** los botones, de 22 px (13) |
| Teléfono vertical | `girar` | **Ajustar** (13) |
| Espera y vacío | «Abriendo capítulo…», «La espina crece con lo que subrayes» | **Bien** |
| Arrastrar con el ratón | recorrer el capítulo | **Bien** |
| Esc por niveles | tarjeta, capítulo, espina | **Bien.** Es el modelo para Atrás (4) |

### 6.7 Lupa

| Superficie | Elementos | Veredicto |
|---|---|---|
| Hoja de búsqueda | `hoja-busqueda`, `texto-busqueda`, `resumen-busqueda`, `btn-cerrar-busqueda` | **Bien.** Recuerda la última búsqueda |
| Resultados | `resultados-busqueda` | **Bien.** Agrupados por capítulo y con lo no leído tapado; el fallo tras un salto está en la 012 |
| Recorrer coincidencias | `navegar-busqueda`, `btn-resultado-anterior`, `posicion-busqueda`, `btn-resultado-siguiente`, `btn-lista-busqueda`, `btn-salir-busqueda` | **Bien** la lógica. Con las barras visibles tapa una línea (10) |

### 6.8 Ajustes de página («Aa»)

| Superficie | Elementos | Veredicto |
|---|---|---|
| Panel | `panel-pagina`, `btn-cerrar-pagina` | **Ajustar** (6 y 11) |
| Letra y Tamaño | `pagina-letra`, `pagina-regla`, botones A y A | **Bien.** Los cambios se ven al instante |
| Márgenes | `data-margen` | **Bien** |
| Interlineado, letras por línea, columnas, alineación, guiones, párrafos, grosor | siete ajustes finos | **Ajustar** (11). A «Más ajustes» |
| Tema y modo claro u oscuro | `pagina-tema`, `data-modo` | **Bien.** No propongo más trabajo en el modo oscuro |
| Restablecer | `btn-restablecer-pagina` | **Ajustar** (1). Cambia todo de golpe; también merece «Deshacer» |

### 6.9 Drive

| Superficie | Elementos | Veredicto |
|---|---|---|
| Sello | `sello-drive` | **Ajustar.** Ya está en la 012 («Activar Drive») |
| Panel | `panel-drive`, `drive-estado`, `drive-detalle`, `btn-cerrar-drive` | **Cambiar** (6). No cierra con Esc ni tocando fuera |
| Conectar y sincronizar | `btn-conectar`, `btn-sincronizar` | **Ajustar** (12). Dos pasos para una intención |
| Prueba técnica | `btn-probar`, `drive-resultado` | **Cambiar** (12). Quitar |
| Desconectar | `btn-desconectar` | **Ajustar** (12). Sin confirmación |
| Avisos | `drive-avisos` | **Bien** (leído en el código) |
| Conflictos entre versiones | `drive-conflictos`, «Conservar esta versión» | **Ajustar** (12). Bien que no se pierda ninguna; mal los códigos de color |

## 7. Por comprobar en la tablet y el teléfono

1. Atrás, con botón y con gesto: ¿sale de la app o la manda al fondo?
2. Las manijas de selección y el menú propio de Android, ¿compiten con nuestra barra?
3. El teclado en pantalla, ¿tapa la nota, el cajón o la lupa?
4. Deslizar cerca de los bordes, ¿activa el gesto del sistema?
5. La esquina del marcador, ¿choca con la barra de estado?
6. Los enlaces a páginas web, ¿se abren en el navegador?
7. Girar el teléfono con la espina abierta.
8. Sincronización real entre la tablet y el PC: descarga, avance y conflictos.

## 8. Comparaciones que no pude confirmar

- El manual oficial de Kindle sobre notas al pie en ventana no se pudo abrir, así que no lo uso como prueba.
- No encontré una página de Android que diga literalmente que Atrás cierra una hoja antes de salir. La propuesta 4 se apoya en la lógica de la app, no en esa cita.
- Lo de Apple Books sobre la flecha de regreso viene de un resumen automático de su página de ayuda, no de una lectura completa.
