// Marcado y datos comunes a los tres prototipos de dirección visual.
// Cada prototipo cambia solo su hoja de estilo y su paleta: así se comparan en igualdad de condiciones.

const LIBROS = [
  { t: "María", a: "Jorge Isaacs", p: 0.34, c: "#5f6f3f", h: "a3f9·c21e" },
  { t: "Don Quijote de la Mancha", a: "Miguel de Cervantes", p: 0.12, c: "#8e3426", h: "07be·44d1" },
  { t: "La vorágine", a: "José Eustasio Rivera", p: 0.78, c: "#2c5248", h: "e91c·0a7f" },
  { t: "Moby Dick", a: "Herman Melville", p: 0.05, c: "#27405a", h: "5d20·b3c8" },
  { t: "Meditaciones", a: "Marco Aurelio", p: 1, c: "#7d6034", h: "c4e7·1f92" },
  { t: "Ensayos", a: "Michel de Montaigne", p: 0.21, c: "#574763", h: "1a8b·d06e" },
  { t: "Lazarillo de Tormes", a: "Anónimo", p: 1, c: "#9a6b2f", h: "f2d3·7c15" },
  { t: "Orgullo y prejuicio", a: "Jane Austen", p: 0.46, c: "#6d3b4a", h: "48a0·e5b9" },
  { t: "La Odisea", a: "Homero", p: 0.63, c: "#2f4b66", h: "93c1·2ad4" },
  { t: "Crimen y castigo", a: "Fiódor Dostoievski", p: 0.09, c: "#3e3a36", h: "6be4·9f03" },
];

// Asterisco de Claude: un trazo neutro (usa el color del texto), nunca un color de la paleta del usuario.
const ASTERISCO = `<svg class="asterisco" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"/></svg>`;

const pct = (p) => (p === 1 ? "Terminado" : `${Math.round(p * 100)} %`);

function portada(l) {
  return `<div class="portada" style="--portada:${l.c}">
      <span class="p-autor">${l.a}</span><span class="p-titulo">${l.t}</span>
    </div>`;
}

function biblioteca() {
  const [actual, ...resto] = LIBROS;
  return `<section class="pantalla biblioteca">
    <header class="barra">
      <span class="marca"><span class="mi">MI</span> lector</span>
      <span class="relleno"></span>
      <button class="boton">Añadir libro</button>
    </header>
    <div class="desplazable">
      <p class="rotulo"><span>Leyendo ahora</span></p>
      <article class="destacado" style="--p:${actual.p}">
        ${portada(actual)}
        <div class="datos">
          <span class="signatura">${actual.h}</span>
          <h2 class="titulo">${actual.t}</h2>
          <p class="autor">${actual.a}</p>
          <div class="progreso"><span></span></div>
          <p class="meta">Capítulo I · 34 % · leído hoy</p>
          <span class="sello">Leyendo</span>
          <button class="boton primario">Seguir leyendo</button>
        </div>
      </article>
      <p class="rotulo"><span>Biblioteca</span> <span class="cuenta">${LIBROS.length} libros</span></p>
      <ul class="estante">
        ${resto
          .map(
            (l) => `<li class="libro" style="--p:${l.p}; --portada:${l.c}">
              ${portada(l)}
              <div class="datos">
                <span class="signatura">${l.h}</span>
                <span class="titulo">${l.t}</span>
                <span class="autor">${l.a}</span>
                <div class="progreso"><span></span></div>
                <span class="meta">${pct(l.p)}</span>
              </div>
            </li>`,
          )
          .join("")}
      </ul>
    </div>
  </section>`;
}

function lectura() {
  // Marcas en la barra de progreso: colores del usuario (llenas) y de Claude (huecas, neutras).
  const marcas = [
    [0.06, "#f2c94c"], [0.11, "claude"], [0.19, "#8fc79a"], [0.27, "#ef8a74"],
    [0.31, "#f2c94c"], [0.33, "claude"],
  ];
  return `<section class="pantalla lectura">
    <header class="barra">
      <button class="boton icono" aria-label="Biblioteca">‹ Biblioteca</button>
      <span class="titulo-libro">María</span>
      <span class="relleno"></span>
      <button class="boton icono">Aa</button>
      <button class="boton icono">Notas <span class="insignia">3</span></button>
    </header>
    <div class="pagina">
      <p class="cabecera">Jorge Isaacs · María</p>
      <h3 class="capitulo"><span>Capítulo</span> <b>I</b></h3>
      <p class="primero">Era yo niño aún cuando me alejaron de la casa paterna para que diera principio a mis estudios en el <span class="marca-claude">colegio del doctor Lorenzo María Lleras</span>, establecido en Bogotá hacía pocos años, y famoso en toda la República por aquel tiempo.</p>
      <aside class="globo de-claude">
        <header>${ASTERISCO}<b>Claude</b><span class="etiqueta">contexto histórico</span></header>
        <p>Lorenzo María Lleras (1811–1868), educador y político bogotano. Su colegio fue de los más reputados de la Nueva Granada a mediados del siglo XIX; Isaacs pasó por sus aulas, de modo que el pasaje tiene algo de autobiográfico.</p>
        <footer><button class="boton">Responder</button><button class="boton">Quedármela</button></footer>
      </aside>
      <p>En la noche víspera de mi viaje, después de la velada, entró a mi cuarto una de mis hermanas, y sin decirme una sola palabra cariñosa, porque los sollozos le embargaban la voz, <mark style="--marca:#f2c94c" class="con-nota">cortó de mi cabeza unos cabellos</mark>: cuando salió, <mark style="--marca:#8fc79a">habían rodado por mi cuello algunas lágrimas suyas</mark>.</p>
      <p>Me dormí llorando y experimenté como un vago presentimiento de muchas penas que debía sufrir después. Esos cabellos quitados a una cabeza infantil; aquella precaución del amor contra la muerte delante de tanta vida, hicieron que durante el sueño vagase mi alma por todos los sitios donde había pasado, sin comprenderlo, las horas más felices de mi existencia.</p>
    </div>
    <footer class="pie">
      <button class="boton icono" aria-label="Página anterior">‹</button>
      <div class="recorrido">
        <div class="pista" style="--p:.34">
          <span class="avance"></span>
          ${marcas
            .map(([x, c]) =>
              c === "claude"
                ? `<i class="tic de-claude" style="left:${x * 100}%"></i>`
                : `<i class="tic" style="left:${x * 100}%; --marca:${c}"></i>`,
            )
            .join("")}
        </div>
        <span class="meta">pág. 12 de 214 · 34 %</span>
      </div>
      <button class="boton icono" aria-label="Página siguiente">›</button>
    </footer>
  </section>`;
}

/**
 * Monta el prototipo.
 * cfg.paletas: { nombre: { claro: {papel, tinta, acento, apoyo}, oscuro: {...} } }
 * Solo esos cuatro colores entran; todo lo demás (bordes, superficies, texto tenue) se deriva en CSS.
 */
function montar(cfg) {
  const nombres = Object.keys(cfg.paletas);
  let paleta = nombres[0];
  let modo = cfg.modoInicial ?? "claro";

  document.body.innerHTML = `<div class="escena">
    <div class="controles">
      <div class="presentacion">
        <p class="sobre">Dirección ${cfg.letra}</p>
        <h1>${cfg.nombre}</h1>
        <p class="lema">${cfg.lema}</p>
      </div>
      <dl class="ficha-tecnica">${cfg.ficha.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
      <div class="mandos">
        <div class="grupo" data-grupo="modo">
          <button data-modo="claro">Claro</button><button data-modo="oscuro">Oscuro</button>
        </div>
        <div class="grupo" data-grupo="paleta">
          ${nombres.map((n) => `<button data-paleta="${n}">${n}</button>`).join("")}
        </div>
        <div class="muestras"></div>
      </div>
    </div>
    <div class="dispositivos">${biblioteca()}${lectura()}</div>
  </div>`;

  const escena = document.querySelector(".escena");
  function aplicar() {
    const colores = cfg.paletas[paleta][modo];
    for (const [k, v] of Object.entries(colores)) escena.style.setProperty(`--${k}`, v);
    escena.dataset.modo = modo;
    document.querySelectorAll("[data-modo]").forEach((b) => b.classList.toggle("activo", b.dataset.modo === modo));
    document.querySelectorAll("[data-paleta]").forEach((b) => b.classList.toggle("activo", b.dataset.paleta === paleta));
    document.querySelector(".muestras").innerHTML = Object.entries(colores)
      .map(([k, v]) => `<span title="${k} ${v}"><i style="background:${v}"></i>${k}</span>`)
      .join("");
  }
  document.querySelectorAll("[data-modo]").forEach((b) => (b.onclick = () => ((modo = b.dataset.modo), aplicar())));
  document.querySelectorAll("[data-paleta]").forEach((b) => (b.onclick = () => ((paleta = b.dataset.paleta), aplicar())));
  aplicar();
}
