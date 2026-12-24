(function() {

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/core/notas.ts
/**
	* ¿No hay nada escrito en ella, ni con el teclado ni a mano? Toda la app lo pregunta aquí: quien
	* mirase solo el texto podría quitar de un toque una nota con tinta (docs/nota-escrita.md §5).
	*/
	function estaVacia(nota, conTinta) {
		return !conTinta && !nota.contenido.trim();
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/core/cuadernos.ts
/** Una entrada de cuaderno que lleva a un pasaje. Las de antes, sin enlace, siguen como estaban. */
	function esEntradaEnlazada(n) {
		return n.tipo === "nota_libro" && !!n.ancla && n.enlaces.length > 0;
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/simbolos-espina.ts
/** Dónde está la letra. El orden también es el orden en que se ponen cuando un pasaje tiene varias. */
	const MANOS = [
		"suelta",
		"capitulo",
		"libro"
	];
	const DIBUJO = {
		suelta: "<path d=\"M8 1C8 1 3.4 8.3 3.4 10.4A4.6 4.6 0 0 0 12.6 10.4C12.6 8.3 8 1 8 1Z\"/>",
		capitulo: "<path class=\"contorno\" d=\"M2 2H7.4L9 4.4H14V14.2H2Z\"/><path d=\"M8 5.6C8 5.6 5.7 9.1 5.7 10.1A2.3 2.3 0 0 0 10.3 10.1C10.3 9.1 8 5.6 8 5.6Z\"/>",
		libro: "<path fill-rule=\"evenodd\" d=\"M8 3.4C6.2 2 3.6 1.6.6 1.8V13C3.6 12.8 6.2 13.2 8 14.6C9.8 13.2 12.4 12.8 15.4 13V1.8C12.4 1.6 9.8 2 8 3.4ZM8 4.8C8 4.8 5.7 8.4 5.7 9.5A2.3 2.3 0 0 0 10.3 9.5C10.3 8.4 8 4.8 8 4.8Z\"/>"
	};
	const NOMBRE = {
		suelta: "Nota suelta, escrita a mano",
		capitulo: "Nota del capítulo, escrita a mano",
		libro: "Nota del libro, escrita a mano"
	};
	/** Lo que lee un lector de pantalla. Con la cita, para no oír diez veces lo mismo. */
	const nombreDeMano = (mano, cita = "") => {
		const corta = cita.length > 60 ? cita.slice(0, 59).trimEnd() + "…" : cita;
		return NOMBRE[mano] + (corta ? `: «${corta}»` : "");
	};
	/** Solo el dibujo. El nombre va en el botón; donde no hay botón propio (la cabeza), se pasa aquí. */
	const simbolo = (mano, nombre = "") => `<svg class="mano" viewBox="0 0 16 16" ${nombre ? `role="img" aria-label="${nombre}"` : "aria-hidden=\"true\""}>${DIBUJO[mano]}</svg>`;

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/core/mapa.ts
	function normalizar(texto) {
		return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
	}
	function sinMarkdown(texto) {
		return texto.replace(/^\s*(?:[-*] |#{1,6} )/gm, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/(\*\*|__|\*|_|`)(\S.*?)(?:\1)/g, "$2").replace(/\s+/g, " ").trim();
	}
	function recortar(texto, limite) {
		if (!texto) return void 0;
		if (texto.length <= limite) return texto;
		const letras = Array.from(texto);
		return letras.length > limite ? letras.slice(0, limite - 1).join("").trimEnd() + "…" : texto;
	}
	function reciente(a, b) {
		return b.creadoEn.localeCompare(a.creadoEn) || a.notaId.localeCompare(b.notaId);
	}
	function construirMapa(notas, capitulos, libroId = notas.find((n) => !n.borrado)?.libroId, conTinta = () => false) {
		const orden = capitulos.filter((c) => Number.isFinite(c.fraccion) && c.fraccion >= 0 && c.fraccion < 1).sort((a, b) => a.fraccion - b.fraccion).filter((c, i, todos) => !i || c.fraccion !== todos[i - 1].fraccion);
		if (!orden.length || orden[0].fraccion > 0) orden.unshift({
			etiqueta: "",
			fraccion: 0,
			href: ""
		});
		const grupos = orden.map(({ etiqueta, fraccion }, i) => ({
			etiqueta,
			desde: fraccion,
			hasta: orden[i + 1]?.fraccion ?? 1,
			marcas: []
		}));
		const cuaderno = [];
		const enCuaderno = /* @__PURE__ */ new Map();
		const conLetra = /* @__PURE__ */ new Map();
		for (const n of notas) {
			if (n.borrado || !esEntradaEnlazada(n) || estaVacia(n, conTinta(n))) continue;
			for (const id of n.enlaces) {
				enCuaderno.set(id, enCuaderno.get(id) || sinMarkdown(n.contenido));
				if (conTinta(n)) conLetra.set(id, (conLetra.get(id) ?? /* @__PURE__ */ new Set()).add(n.capituloCfi ? "capitulo" : "libro"));
			}
		}
		for (const nota of notas) {
			if (nota.libroId !== libroId || nota.borrado || nota.tipo === "consulta") continue;
			const contenido = sinMarkdown(nota.contenido);
			const cita = nota.ancla?.cita.replace(/\s+/g, " ").trim() ?? "";
			const aMano = conTinta(nota);
			const ficha = {
				notaId: nota.id,
				creadoEn: nota.creadoEn,
				tieneNota: !estaVacia(nota, aMano),
				aMano,
				extracto: recortar(contenido, 80),
				cita: recortar(cita, 120),
				busqueda: normalizar(cita) + "\n" + normalizar(contenido)
			};
			if (nota.tipo === "nota_libro") {
				cuaderno.push({
					...ficha,
					tipo: nota.tipo,
					...nota.capituloCfi && { deCapitulo: nota.capitulo ?? "" }
				});
				continue;
			}
			if (!nota.ancla || !Number.isFinite(nota.ancla.fraccion)) continue;
			const f = Math.max(0, Math.min(1, nota.ancla.fraccion));
			const grupo = grupos.find((c) => f < c.hasta) ?? grupos[grupos.length - 1];
			const alli = enCuaderno.get(nota.id);
			const letra = new Set(conLetra.get(nota.id));
			if (aMano) letra.add(nota.tipo === "nota_capitulo" ? "capitulo" : "suelta");
			grupo.marcas.push({
				...ficha,
				...alli !== void 0 && {
					enCuaderno: alli,
					tieneNota: true
				},
				tipo: nota.tipo,
				color: nota.color,
				estilo: nota.estilo,
				manos: MANOS.filter((d) => letra.has(d)),
				fraccion: nota.tipo === "nota_capitulo" ? grupo.desde : f
			});
		}
		for (const c of grupos) c.marcas.sort((a, b) => a.fraccion - b.fraccion);
		return {
			capitulos: grupos,
			cuaderno: cuaderno.sort(reciente)
		};
	}
	function finDeTramo(ancla, caracteresDelLibro) {
		const longitud = caracteresDelLibro > 0 ? ancla.cita.length / caracteresDelLibro : 0;
		return Math.min(1, Math.max(ancla.fraccionFin ?? ancla.fraccion, ancla.fraccion + longitud));
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/core/espina.ts
	const PERFIL = {
		peso: .15,
		inclinar: 1.4,
		amarre: 16,
		escala: 1.15,
		telefono: {
			ancho: 172,
			separacion: 8,
			paso: 4,
			aire: 28,
			inicio: 160,
			corte: 130
		},
		grande: {
			ancho: 218,
			separacion: 10,
			paso: 5,
			aire: 44,
			inicio: 220,
			corte: 170
		}
	};
	function comienzoYFinal(texto, limite) {
		const limpio = texto.trim().replace(/\s+/g, " ");
		if (limpio.length <= limite) return [limpio];
		const inicio = limpio.slice(0, Math.floor(limite * .55) + 1);
		const final = limpio.slice(-Math.floor(limite * .42) - 1);
		const palabras = limpio.split(" ");
		if (palabras.length < 3) return [limpio];
		return [inicio.lastIndexOf(" ") > 0 ? inicio.slice(0, inicio.lastIndexOf(" ")) : palabras[0], final.includes(" ") ? final.slice(final.indexOf(" ") + 1) : palabras[palabras.length - 1]];
	}
	function romano(numero) {
		let texto = "";
		for (const [n, letra] of [
			[1e3, "M"],
			[900, "CM"],
			[500, "D"],
			[400, "CD"],
			[100, "C"],
			[90, "XC"],
			[50, "L"],
			[40, "XL"],
			[10, "X"],
			[9, "IX"],
			[5, "V"],
			[4, "IV"],
			[1, "I"]
		]) while (numero >= n) {
			numero -= n;
			texto += letra;
		}
		return texto;
	}
	function repartirPistas(tramos, paso) {
		const fin = [];
		const pistas = /* @__PURE__ */ new Map();
		for (const { id, a, b } of [...tramos].sort((u, v) => u.a - v.a)) {
			let k = fin.findIndex((f) => f + 2 <= a);
			if (k < 0) k = fin.length;
			fin[k] = b;
			pistas.set(id, (k % 2 ? 1 : -1) * (6 + Math.floor(k / 2) * paso));
		}
		return {
			pistas,
			alto: Math.ceil(fin.length / 2) * paso + 10
		};
	}
	/**
	* Una hilera de fichas del mismo ancho que se añaden en el orden del libro. Cada una quiere
	* quedar centrada en su pasaje. Las que chocan forman un grupo y se reparten a los dos lados,
	* de modo que sus líneas se abren a izquierda y derecha en vez de empujarse todas hacia el final.
	*/
	var Hilera = class {
		ancho;
		separacion;
		min;
		max;
		grupos = [];
		cuantas = 0;
		constructor(ancho, separacion, min, max) {
			this.ancho = ancho;
			this.separacion = separacion;
			this.min = min;
			this.max = max;
		}
		/** Cómo quedaría el último grupo con una ficha más, sin añadirla todavía. */
		juntar(ideal) {
			const paso = this.ancho + this.separacion;
			const situar = (g) => {
				g.x = Math.max(this.min, Math.min(this.max - this.ancho - (g.n - 1) * paso, g.suma / g.n));
				return g;
			};
			let actual = situar({
				x: 0,
				n: 1,
				suma: ideal,
				primera: ideal
			});
			let quedan = this.grupos.length;
			while (quedan && this.grupos[quedan - 1].x + this.grupos[quedan - 1].n * paso > actual.x) {
				const g = this.grupos[--quedan];
				actual = situar({
					x: 0,
					n: g.n + actual.n,
					suma: g.suma + actual.suma - actual.n * g.n * paso,
					primera: g.primera
				});
			}
			return {
				actual,
				quedan,
				x: actual.x + (actual.n - 1) * paso
			};
		}
		/**
		* Dónde caería la ficha y cuánto se alejaría de su pasaje la peor parada. Un grupo que topa con
		* el borde ya no puede abrirse a los dos lados y se iría todo hacia uno: ese sesgo también cuenta.
		*/
		probar(ideal) {
			const cabe = (this.cuantas + 1) * (this.ancho + this.separacion) - this.separacion <= this.max - this.min;
			const { actual, x } = this.juntar(ideal);
			const sesgo = Math.abs(actual.x - actual.suma / actual.n);
			return {
				x,
				desvio: cabe ? Math.max(Math.abs(x - ideal), Math.abs(actual.x - actual.primera)) + sesgo : 1e400
			};
		}
		poner(ideal) {
			const { actual, quedan } = this.juntar(ideal);
			this.grupos.length = quedan;
			this.grupos.push(actual);
			this.cuantas++;
		}
		/** El borde izquierdo de cada ficha, en el orden en que se pusieron. */
		posiciones() {
			return this.grupos.flatMap((g) => Array.from({ length: g.n }, (_, k) => g.x + k * (this.ancho + this.separacion)));
		}
	};
	/**
	* Una barra por cada nota del libro entero, en el orden de la lectura. Las que comparten lugar se
	* ponen una junto a otra, repartidas a los dos lados de su pasaje. El lado de la espina depende
	* solo del orden: al acercar, las barras se separan pero ninguna salta de arriba abajo.
	*/
	function repartirBarras(xs, lados, paso, min, max) {
		const barras = xs.map((x, i) => ({
			x,
			lado: lados[i]
		}));
		const mayor = Math.max(1, ...[1, -1].map((s) => lados.filter((l) => l === s).length));
		const cabe = Math.min(paso, (max - min) / mayor);
		for (const lado of [1, -1]) {
			const hilera = new Hilera(cabe, 0, min, max);
			const suyas = barras.filter((b) => b.lado === lado);
			suyas.forEach((b) => hilera.poner(b.x - cabe / 2));
			hilera.posiciones().forEach((x, i) => {
				suyas[i].x = x + cabe / 2;
			});
		}
		return {
			barras,
			paso: cabe
		};
	}
	/** El punto del borde de la ficha más cercano al pasaje: la línea se inclina solo lo necesario. */
	function amarre(centro, x, ancho, margen) {
		return Math.max(x + margen, Math.min(x + ancho - margen, centro));
	}
	function acomodarFichas(medidas, anchoVisible, altoVisible, telefono, altoNota = 0) {
		const { peso, inclinar, amarre: orilla, escala } = PERFIL;
		const { ancho: ficha, separacion, paso, aire, inicio: columna } = telefono ? PERFIL.telefono : PERFIL.grande;
		const inicio = columna + ficha / 2, final = ficha / 2 + 20;
		const media = medidas.reduce((s, m) => s + m.alto, 0) / Math.max(1, medidas.length) + separacion;
		const filas = Math.max(2, Math.floor((altoVisible / 2 - 60) / media));
		const util = Math.max(anchoVisible - inicio - final, Math.ceil(medidas.length / (2 * filas)) * (ficha + separacion) * escala);
		const ancho = inicio + util + final;
		const X = (f) => inicio + f * util;
		const tramos = medidas.flatMap((m) => m.fin === void 0 ? [] : [{
			id: m.id,
			a: X(m.inicio),
			b: Math.max(X(m.inicio) + 3, X(m.fin))
		}]);
		const reparto = repartirPistas(tramos, paso);
		const orden = medidas.map((m) => ({
			id: m.id,
			alto: m.alto,
			centro: X((m.inicio + (m.fin ?? m.inicio)) / 2)
		})).sort((a, b) => a.centro - b.centro);
		const suelo = reparto.alto + aire;
		const seTocan = (a, b) => a < b + ficha && b < a + ficha;
		const base = (x, vecinas) => vecinas.reduce((h, v) => seTocan(x, v.x) ? Math.max(h, v.y + v.alto) : h, suelo);
		const lados = [[], []];
		const nueva = () => ({
			hilera: new Hilera(ficha, separacion, columna - 10, ancho - 10),
			fichas: []
		});
		const colocadas = orden.map((m) => {
			const ideal = m.centro - ficha / 2;
			let mejor = {
				x: ideal,
				y: 0,
				lado: 0,
				k: 0,
				coste: 1e400
			};
			lados.forEach((filas, lado) => {
				for (let k = 0; k <= filas.length; k++) {
					const { x, desvio } = (filas[k] ?? nueva()).hilera.probar(ideal);
					const y = base(x, filas.slice(0, k).flatMap((f) => f.fichas.slice(-3))) + separacion;
					const acostada = Math.max(0, desvio - ficha / 2 + orilla);
					const coste = y + peso * desvio + inclinar * acostada;
					if (coste < mejor.coste) mejor = {
						x,
						y,
						lado,
						k,
						coste
					};
				}
			});
			const fila = lados[mejor.lado][mejor.k] ??= nueva();
			const puesta = {
				...m,
				x: mejor.x,
				y: mejor.y,
				arriba: mejor.lado === 0
			};
			fila.hilera.poner(ideal);
			fila.fichas.push(puesta);
			return puesta;
		});
		const alturas = lados.map((filas) => {
			const apoyadas = [];
			for (const { hilera, fichas } of filas) {
				const xs = hilera.posiciones();
				fichas.forEach((f, i) => {
					f.x = xs[i];
				});
				fichas.forEach((f) => {
					f.y = base(f.x, apoyadas) + separacion;
				});
				apoyadas.push(...fichas);
			}
			return apoyadas.reduce((h, f) => Math.max(h, f.y + f.alto), suelo);
		});
		const eje = Math.max(alturas[0] + 70, altoVisible / 2);
		return {
			ancho,
			alto: Math.max(altoVisible, eje + Math.max(altoNota, alturas[1]) + 50),
			eje,
			inicio,
			util,
			tramos: tramos.map((t) => ({
				...t,
				y: eje + reparto.pistas.get(t.id)
			})),
			fichas: colocadas.map((f) => ({
				...f,
				top: f.arriba ? eje - f.y - f.alto : eje + f.y,
				origen: eje + (reparto.pistas.get(f.id) ?? 0)
			}))
		};
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/core/recorte.ts
	const CORTES = {
		trozo: {
			ancho: 340,
			parte: .5,
			alto: .6
		},
		ficha: {
			ancho: 440,
			parte: 1,
			alto: .85
		},
		lista: {
			ancho: 480,
			parte: 1,
			alto: .42
		},
		leer: {
			ancho: 640,
			parte: 1,
			alto: 1e400,
			todas: true
		},
		hoja: {
			ancho: 1e3,
			parte: 1,
			alto: 1e400,
			todas: true
		}
	};
	const DISTINTO = 36;
	/**
	* La zona escrita y si el papel es claro. El papel es el color que más se repite. Una fila o columna
	* casi llena es un renglón o un margen impreso, no letra. Si no se distingue, vale la hoja entera.
	*/
	function zonaConTinta(pixeles, ancho, alto) {
		const veces = /* @__PURE__ */ new Map();
		const cubo = (i) => pixeles[i] >> 4 << 8 | pixeles[i + 1] >> 4 << 4 | pixeles[i + 2] >> 4;
		for (let i = 0; i < ancho * alto * 4; i += 4) veces.set(cubo(i), (veces.get(cubo(i)) ?? 0) + 1);
		const papel = [...veces].reduce((a, b) => b[1] > a[1] ? b : a, [4095, 0])[0];
		const [r, g, b] = [
			papel >> 8,
			papel >> 4 & 15,
			papel & 15
		].map((v) => v * 16 + 8);
		const claro = .3 * r + .59 * g + .11 * b > 128;
		const filas = new Array(alto).fill(0), columnas = new Array(ancho).fill(0);
		const tinta = new Uint8Array(ancho * alto);
		for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
			const i = (y * ancho + x) * 4;
			if (Math.max(Math.abs(pixeles[i] - r), Math.abs(pixeles[i + 1] - g), Math.abs(pixeles[i + 2] - b)) > DISTINTO) {
				tinta[y * ancho + x] = 1;
				filas[y]++;
				columnas[x]++;
			}
		}
		let x0 = ancho, x1 = -1, y0 = alto, y1 = -1, total = 0;
		for (let y = 0; y < alto; y++) {
			if (filas[y] > ancho * .7) continue;
			for (let x = 0; x < ancho; x++) {
				if (!tinta[y * ancho + x] || columnas[x] > alto * .7) continue;
				total++;
				x0 = Math.min(x0, x);
				x1 = Math.max(x1, x);
				y0 = Math.min(y0, y);
				y1 = Math.max(y1, y);
			}
		}
		if (total < 3) return {
			zona: {
				x: 0,
				y: 0,
				ancho,
				alto
			},
			claro
		};
		return {
			zona: {
				x: x0,
				y: y0,
				ancho: x1 - x0 + 1,
				alto: y1 - y0 + 1
			},
			claro
		};
	}
	/** El rectángulo de la página que se enseña, y si por la derecha o por abajo quedó letra fuera. */
	function recortarHoja(zona, ancho, alto, corte) {
		const aire = ancho * .03;
		const w = Math.min(corte.parte * ancho, Math.max(ancho * (corte.todas ? 1 : .5), zona.ancho + 2 * aire));
		const x = Math.max(0, Math.min(ancho - w, zona.x - aire));
		const y = Math.max(0, zona.y - aire);
		const h = Math.min(alto - y, zona.alto + 2 * aire, w * corte.alto);
		return {
			x,
			y,
			ancho: w,
			alto: h,
			sigueDerecha: zona.x + zona.ancho > x + w,
			sigueAbajo: zona.y + zona.alto > y + h
		};
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/letra-a-mano.ts
	const ANALISIS = 240;
	var LetraAMano = class {
		fuente;
		listas = /* @__PURE__ */ new Map();
		enCurso = /* @__PURE__ */ new Map();
		cola = Promise.resolve();
		constructor(fuente) {
			this.fuente = fuente;
		}
		/**
		* Pone la letra en cada hueco `[data-hoja]`. Lo que ya está recortado entra en el acto. Lo demás,
		* al llegar; hasta entonces, o si la hoja no está en este dispositivo, queda el texto del hueco.
		*/
		async colocar(raiz, nota) {
			await Promise.all([...raiz.querySelectorAll("[data-hoja]")].map(async (hueco) => {
				const suya = nota(hueco.dataset.hoja);
				if (!suya) return;
				const corte = hueco.dataset.corte;
				const { clave, paginas } = this.pedir(suya, corte);
				if (!this.listas.has(clave)) {
					await this.recortar(clave, paginas, corte);
					if (!hueco.isConnected) return;
				}
				const lienzos = this.listas.get(clave);
				if (!lienzos?.length) return;
				hueco.replaceChildren(...lienzos);
				hueco.classList.add("lista");
				hueco.classList.toggle("varias", paginas.length > lienzos.length);
			}));
		}
		/** Deja listos los recortes, para poder medir las fichas con su letra dentro. */
		async preparar(notas, corte) {
			await Promise.all(notas.map((n) => {
				const { clave, paginas } = this.pedir(n, corte);
				return this.listas.has(clave) ? void 0 : this.recortar(clave, paginas, corte);
			}));
		}
		/** Olvida los recortes de una nota, y también los que aún esperaban turno. */
		soltar(notaId) {
			for (const guardados of [this.listas, this.enCurso]) for (const clave of guardados.keys()) if (clave.split("|")[1] === notaId) guardados.delete(clave);
		}
		vaciar() {
			this.listas.clear();
			this.enCurso.clear();
		}
		pedir(nota, corte) {
			const paginas = this.fuente.paginas(nota).filter((p) => p.marca);
			return {
				paginas,
				clave: corte + "|" + nota.id + "|" + paginas.map((p) => p.paginaId + ":" + p.marca).join()
			};
		}
		recortar(clave, paginas, corte) {
			let tarea = this.enCurso.get(clave);
			if (tarea) return tarea;
			const elegidas = "todas" in CORTES[corte] ? paginas : paginas.slice(0, 1);
			tarea = this.cola = this.cola.then(async () => {
				if (this.enCurso.get(clave) !== tarea) return;
				const lienzos = [];
				for (const [i, { paginaId }] of elegidas.entries()) try {
					const imagen = await this.fuente.imagen(paginaId);
					if (!imagen) continue;
					const lienzo = await dibujar(imagen, corte);
					lienzo.setAttribute("role", "img");
					lienzo.setAttribute("aria-label", elegidas.length > 1 ? `Escrita a mano, página ${i + 1} de ${elegidas.length}` : "Escrita a mano");
					lienzos.push(lienzo);
				} catch (error) {
					console.warn("No se pudo mostrar una hoja escrita a mano", error);
				}
				if (this.enCurso.get(clave) !== tarea) return;
				this.enCurso.delete(clave);
				this.listas.set(clave, lienzos);
			});
			this.enCurso.set(clave, tarea);
			return tarea;
		}
	};
	async function dibujar(imagen, nombre) {
		const mapa = await createImageBitmap(imagen);
		try {
			const lienzo = (ancho, alto) => {
				const el = document.createElement("canvas");
				el.width = Math.max(1, Math.round(ancho));
				el.height = Math.max(1, Math.round(alto));
				const c = el.getContext("2d", { willReadFrequently: ancho === ANALISIS });
				c.imageSmoothingQuality = "high";
				return {
					el,
					c
				};
			};
			const pequena = lienzo(ANALISIS, ANALISIS * mapa.height / mapa.width);
			const { width: w, height: h } = pequena.el;
			pequena.c.fillStyle = "white";
			pequena.c.fillRect(0, 0, w, h);
			pequena.c.drawImage(mapa, 0, 0, w, h);
			const { zona, claro } = zonaConTinta(pequena.c.getImageData(0, 0, w, h).data, w, h);
			const corte = CORTES[nombre];
			const r = recortarHoja(zona, w, h, corte);
			const escala = mapa.width / w;
			const ancho = Math.min(corte.ancho, r.ancho * escala);
			const { el, c } = lienzo(ancho, ancho * r.alto / r.ancho);
			c.fillStyle = "white";
			c.fillRect(0, 0, el.width, el.height);
			c.drawImage(mapa, r.x * escala, r.y * escala, r.ancho * escala, r.alto * escala, 0, 0, el.width, el.height);
			c.globalCompositeOperation = "destination-out";
			const desvanecer = (x0, y0, x1, y1) => {
				const g = c.createLinearGradient(x0, y0, x1, y1);
				g.addColorStop(0, "transparent");
				g.addColorStop(1, "black");
				c.fillStyle = g;
				c.fillRect(0, 0, el.width, el.height);
			};
			if (r.sigueDerecha) desvanecer(el.width * .8, 0, el.width, 0);
			if (r.sigueAbajo) desvanecer(0, el.height * .75, 0, el.height);
			el.dataset.papel = claro ? "claro" : "oscuro";
			return el;
		} finally {
			mapa.close();
		}
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/lienzo-libre.ts
	const UMBRAL_DEDO = 8;
	const UMBRAL_RATON = 4;
	const FRENADO_MS = 325;
	function lienzoLibre(vista, girada, acercar) {
		const dedos = /* @__PURE__ */ new Map();
		let par;
		let movido = false;
		let inicio = {
			x: 0,
			y: 0
		};
		let sitio = {
			x: 0,
			y: 0
		};
		let velocidad = {
			x: 0,
			y: 0
		};
		let ultimo = 0;
		let inercia = 0, dibujo = 0;
		const punto = (ev) => {
			const r = vista.getBoundingClientRect();
			return girada() ? {
				x: ev.clientY - r.top,
				y: r.right - ev.clientX
			} : {
				x: ev.clientX - r.left,
				y: ev.clientY - r.top
			};
		};
		const mover = (dx, dy) => {
			sitio.x = Math.max(0, Math.min(vista.scrollWidth - vista.clientWidth, sitio.x - dx));
			sitio.y = Math.max(0, Math.min(vista.scrollHeight - vista.clientHeight, sitio.y - dy));
			vista.scrollLeft = sitio.x;
			vista.scrollTop = sitio.y;
		};
		const situar = () => {
			sitio = {
				x: vista.scrollLeft,
				y: vista.scrollTop
			};
		};
		const frenar = () => {
			const iba = inercia !== 0;
			cancelAnimationFrame(inercia);
			inercia = 0;
			return iba;
		};
		const pellizcar = () => {
			dibujo = 0;
			if (!par || dedos.size < 2) return;
			const [a, b] = [...dedos.values()];
			const [c, d] = par;
			par = [a, b];
			situar();
			mover((a.x + b.x - c.x - d.x) / 2, (a.y + b.y - c.y - d.y) / 2);
			const antes = Math.max(24, Math.hypot(c.x - d.x, c.y - d.y));
			acercar(Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)) / antes, {
				x: (a.x + b.x) / 2,
				y: (a.y + b.y) / 2
			});
		};
		vista.addEventListener("pointerdown", (ev) => {
			if (ev.button !== 0 || dedos.size >= 2 || ev.target.closest(".desplegada")) return;
			const iba = frenar();
			if (!dedos.size) movido = iba;
			dedos.set(ev.pointerId, punto(ev));
			if (dedos.size === 1) {
				inicio = punto(ev);
				velocidad = {
					x: 0,
					y: 0
				};
				situar();
				return;
			}
			movido = true;
			par = [...dedos.values()];
			for (const id of dedos.keys()) vista.setPointerCapture(id);
			vista.classList.add("arrastrando", "pellizcando");
		});
		vista.addEventListener("pointermove", (ev) => {
			const antes = dedos.get(ev.pointerId);
			if (!antes) return;
			const ahora = punto(ev);
			if (dedos.size === 2) {
				dedos.set(ev.pointerId, ahora);
				dibujo ||= requestAnimationFrame(pellizcar);
				return;
			}
			if (!movido || !vista.classList.contains("arrastrando")) {
				const umbral = ev.pointerType === "mouse" ? UMBRAL_RATON : UMBRAL_DEDO;
				if (Math.hypot(ahora.x - inicio.x, ahora.y - inicio.y) < umbral) return;
				movido = true;
				vista.setPointerCapture(ev.pointerId);
				vista.classList.add("arrastrando");
				dedos.set(ev.pointerId, ahora);
				ultimo = ev.timeStamp;
				return;
			}
			const dx = ahora.x - antes.x, dy = ahora.y - antes.y;
			const ms = Math.max(1, ev.timeStamp - ultimo);
			ultimo = ev.timeStamp;
			velocidad = {
				x: velocidad.x * .6 + dx / ms * .4,
				y: velocidad.y * .6 + dy / ms * .4
			};
			dedos.set(ev.pointerId, ahora);
			mover(dx, dy);
		});
		const soltar = (ev) => {
			if (!dedos.has(ev.pointerId)) return;
			if (dibujo) {
				cancelAnimationFrame(dibujo);
				pellizcar();
			}
			dedos.delete(ev.pointerId);
			par = void 0;
			vista.classList.remove("pellizcando");
			situar();
			if (dedos.size) {
				velocidad = {
					x: 0,
					y: 0
				};
				return;
			}
			vista.classList.remove("arrastrando");
			const quieto = ev.timeStamp - ultimo > 60 || Math.hypot(velocidad.x, velocidad.y) < .1;
			if (ev.type !== "pointerup" || ev.pointerType === "mouse" || !movido || quieto || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
			let t = performance.now();
			const seguir = (ahora) => {
				const ms = Math.max(0, ahora - t);
				t = ahora;
				mover(velocidad.x * ms, velocidad.y * ms);
				const freno = Math.exp(-ms / FRENADO_MS);
				velocidad = {
					x: velocidad.x * freno,
					y: velocidad.y * freno
				};
				inercia = vista.isConnected && Math.hypot(velocidad.x, velocidad.y) > .02 ? requestAnimationFrame(seguir) : 0;
			};
			inercia = requestAnimationFrame(seguir);
		};
		vista.addEventListener("pointerup", soltar);
		vista.addEventListener("pointercancel", soltar);
		vista.addEventListener("click", (ev) => {
			if (movido && ev.detail) ev.stopPropagation();
		});
		vista.addEventListener("wheel", (ev) => {
			frenar();
			if (ev.ctrlKey || ev.metaKey) {
				ev.preventDefault();
				acercar(Math.exp(-Math.max(-24, Math.min(24, ev.deltaY)) * .01), punto(ev));
			} else if (!ev.deltaX && !ev.shiftKey && vista.scrollHeight <= vista.clientHeight) {
				ev.preventDefault();
				vista.scrollLeft += ev.deltaY;
			}
		}, { passive: false });
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/tema-color.ts
/** Convierte "#rgb" o "#rrggbb" en sus tres canales. Lanza un error si el texto no es un color. */
	function leerHex(hex) {
		const limpio = hex.trim().replace(/^#/, "");
		const largo = limpio.length === 3 ? limpio.replace(/./g, (c) => c + c) : limpio;
		if (!/^[0-9a-f]{6}$/i.test(largo)) throw new Error(`Color no válido: «${hex}»`);
		const n = parseInt(largo, 16);
		return {
			r: (n >> 16 & 255) / 255,
			g: (n >> 8 & 255) / 255,
			b: (n & 255) / 255
		};
	}
	/** Escribe un color como "#rrggbb" (minúsculas), recortando los canales que se salgan de 0–1. */
	function escribirHex({ r, g, b }) {
		const canal = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0");
		return `#${canal(r)}${canal(g)}${canal(b)}`;
	}
	const aLineal = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
	const aGamma = (c) => c <= .0031308 ? c * 12.92 : 1.055 * Math.max(c, 0) ** (1 / 2.4) - .055;
	function aOklab({ r, g, b }) {
		const [R, G, B] = [
			aLineal(r),
			aLineal(g),
			aLineal(b)
		];
		const l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B);
		const m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B);
		const s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B);
		return [
			.2104542553 * l + .793617785 * m - .0040720468 * s,
			1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
			.0259040371 * l + .7827717662 * m - .808675766 * s
		];
	}
	function deOklab([L, a, b]) {
		const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
		const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
		const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
		return {
			r: aGamma(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s),
			g: aGamma(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s),
			b: aGamma(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)
		};
	}
	/**
	* Mezcla dos colores en OKLab. `proporcion` es cuánto hay de `b`: 0 devuelve `a`, 1 devuelve `b`.
	* Equivale a `color-mix(in oklab, a, b proporcion)` de CSS.
	*/
	function mezclar(a, b, proporcion) {
		const [x, y] = [aOklab(leerHex(a)), aOklab(leerHex(b))];
		const t = Math.min(1, Math.max(0, proporcion));
		return escribirHex(deOklab([
			0,
			1,
			2
		].map((i) => x[i] + (y[i] - x[i]) * t)));
	}
	/** Luminancia relativa según las pautas de accesibilidad WCAG (0 = negro, 1 = blanco). */
	function luminancia(hex) {
		const { r, g, b } = leerHex(hex);
		return .2126 * aLineal(r) + .7152 * aLineal(g) + .0722 * aLineal(b);
	}
	/**
	* Contraste WCAG entre dos colores: de 1 (iguales) a 21 (negro sobre blanco).
	* Referencias: 4,5 es el mínimo para texto normal; 7, el nivel alto (AAA) para leer mucho rato;
	* 3, el mínimo para bordes y elementos gráficos.
	*/
	function contraste(a, b) {
		const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
		return (x + .05) / (y + .05);
	}
	/**
	* Devuelve `color` o, si no se lee bien sobre todos los `fondos`, el mismo color
	* oscurecido (fondos claros) o aclarado (fondos oscuros) lo justo para alcanzar `minimo`.
	* Conserva el tono: un rojo sigue siendo rojo, solo más profundo o más luminoso.
	*/
	function asegurarContraste(color, fondos, minimo) {
		const peor = (c) => Math.min(...fondos.map((f) => contraste(c, f)));
		if (peor(color) >= minimo) return color;
		const extremo = fondos.reduce((s, f) => s + luminancia(f), 0) / fondos.length > .18 ? "#000000" : "#ffffff";
		for (let t = .02; t <= 1; t += .02) {
			const candidato = mezclar(color, extremo, t);
			if (peor(candidato) >= minimo) return candidato;
		}
		return extremo;
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/tema.ts
/** Contrastes mínimos que el motor garantiza (WCAG). */
	const MINIMOS = {
		texto: 7,
		textoSecundario: 4.5,
		trazo: 3
	};
	/** Temas incluidos. El primero es el predeterminado. */
	const TEMAS = [
		{
			id: "manila",
			nombre: "Manila",
			claro: {
				papel: "#ebe2cc",
				tinta: "#262422",
				acento: "#b3392a",
				apoyo: "#2f5f8f"
			},
			oscuro: {
				papel: "#1e1d1a",
				tinta: "#e8dfcb",
				acento: "#e67c64",
				apoyo: "#86aee0"
			}
		},
		{
			id: "archivo-verde",
			nombre: "Archivo verde",
			claro: {
				papel: "#e3e6d8",
				tinta: "#20251f",
				acento: "#2f6b4f",
				apoyo: "#8a5a2b"
			},
			oscuro: {
				papel: "#191c19",
				tinta: "#e2e6d8",
				acento: "#7cc39b",
				apoyo: "#d9a36b"
			}
		},
		{
			id: "papel-copia",
			nombre: "Papel copia",
			claro: {
				papel: "#e9ecf2",
				tinta: "#1c2230",
				acento: "#3346a8",
				apoyo: "#b4532a"
			},
			oscuro: {
				papel: "#171a22",
				tinta: "#e3e6ef",
				acento: "#9aa9f2",
				apoyo: "#e49a73"
			}
		}
	];
	/**
	* Deriva todas las variables del tema a partir de una paleta.
	* Los nombres de antes (--fondo, --texto, --tenue, --borde, --acento, --aviso) se conservan
	* como alias, porque otras pantallas ya los usan.
	*/
	function derivarTokens(paleta, modo) {
		for (const c of Object.values(paleta)) leerHex(c);
		const papel = paleta.papel;
		const tinta = asegurarContraste(paleta.tinta, [papel], MINIMOS.texto);
		const superficie = mezclar(papel, tinta, .06);
		const hundido = mezclar(papel, tinta, .13);
		const borde = mezclar(papel, tinta, .2);
		const fondos = [
			papel,
			superficie,
			hundido
		];
		const tenue = asegurarContraste(mezclar(tinta, papel, .38), fondos, MINIMOS.textoSecundario);
		const fondosColor = [papel, superficie];
		const acento = asegurarContraste(paleta.acento, fondosColor, MINIMOS.textoSecundario);
		const apoyo = asegurarContraste(paleta.apoyo, fondosColor, MINIMOS.textoSecundario);
		const sobreAcento = contraste(papel, acento) >= contraste(tinta, acento) ? papel : tinta;
		const acentoSuave = mezclar(papel, acento, .15);
		return {
			papel,
			tinta,
			superficie,
			hundido,
			borde,
			tenue,
			acento,
			"sobre-acento": sobreAcento,
			"acento-suave": acentoSuave,
			apoyo,
			renglon: mezclar(superficie, apoyo, modo === "claro" ? .28 : .22),
			claude: asegurarContraste(mezclar(tinta, papel, .45), fondos, MINIMOS.trazo),
			mesa: modo === "claro" ? mezclar(papel, tinta, .2) : mezclar(papel, "#000000", .3),
			"fuerza-marca": modo === "claro" ? "50%" : "38%",
			fondo: papel,
			texto: tinta,
			aviso: acentoSuave
		};
	}
	/** Decide el modo efectivo: el elegido o, con «sistema», el del dispositivo. */
	function resolverModo(preferencia, sistemaOscuro) {
		if (preferencia === "sistema") return sistemaOscuro ? "oscuro" : "claro";
		return preferencia;
	}
	/** Busca un tema por su id; si no existe, devuelve el predeterminado. */
	function buscarTema(id) {
		return TEMAS.find((t) => t.id === id) ?? TEMAS[0];
	}
	/** Escribe los tokens como variables CSS en un elemento (normalmente <html>). */
	function aplicarTokens(raiz, tokens, modo) {
		for (const [nombre, valor] of Object.entries(tokens)) raiz.style.setProperty(`--${nombre}`, valor);
		raiz.dataset.modo = modo;
		raiz.style.colorScheme = modo === "claro" ? "light" : "dark";
		raiz.ownerDocument.querySelector("meta[name=\"theme-color\"]")?.setAttribute("content", tokens.papel);
	}
	const oyentes = /* @__PURE__ */ new Set();
	let actual = null;
	/** Pone el tema según la preferencia y avisa a los oyentes. Devuelve lo aplicado. */
	function ponerTema(preferencia, sistemaOscuro = matchMedia("(prefers-color-scheme: dark)").matches, raiz = document.documentElement) {
		const tema = buscarTema(preferencia.tema);
		const modo = resolverModo(preferencia.modo, sistemaOscuro);
		const tokens = derivarTokens(tema[modo], modo);
		aplicarTokens(raiz, tokens, modo);
		actual = {
			tema,
			modo,
			tokens
		};
		oyentes.forEach((f) => f(actual));
		return actual;
	}
	function temaActual() {
		return actual;
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/catalogo-fuentes.ts
	const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
	const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
	const variable = (normal, cursiva, pesos) => [{
		url: normal,
		estilo: "normal",
		peso: pesos,
		rango: LATIN
	}, {
		url: cursiva,
		estilo: "italic",
		peso: pesos,
		rango: LATIN
	}];
	const estatica = (caras) => caras.map(([url, estilo, peso]) => ({
		url,
		estilo,
		peso,
		rango: LATIN
	}));
	const CATALOGO = [
		{
			id: "newsreader",
			nombre: "Newsreader",
			nota: "Editorial, con tamaño óptico. La de la casa",
			respaldo: "serif",
			variable: true,
			pesoMinimo: 200,
			caras: [
				...variable("", "", "200 800"),
				{
					url: "",
					estilo: "normal",
					peso: "200 800",
					rango: LATIN_EXT
				},
				{
					url: "",
					estilo: "italic",
					peso: "200 800",
					rango: LATIN_EXT
				}
			]
		},
		{
			id: "literata",
			nombre: "Literata",
			nota: "La de Google Play Libros, hecha para leer libros en pantalla",
			respaldo: "serif",
			variable: true,
			pesoMinimo: 200,
			caras: variable("", "", "200 900")
		},
		{
			id: "source-serif",
			nombre: "Source Serif 4",
			nota: "Sobria y muy clara, de Adobe",
			respaldo: "serif",
			variable: true,
			pesoMinimo: 200,
			caras: variable("", "", "200 900")
		},
		{
			id: "eb-garamond",
			nombre: "EB Garamond",
			nota: "Garamond clásica, del siglo XVI. Pide tamaño grande",
			respaldo: "serif",
			variable: true,
			pesoMinimo: 400,
			caras: variable("", "", "400 800")
		},
		{
			id: "crimson",
			nombre: "Crimson Pro",
			nota: "De libro antiguo, más ligera",
			respaldo: "serif",
			variable: true,
			pesoMinimo: 200,
			caras: variable("", "", "200 900")
		},
		{
			id: "spectral",
			nombre: "Spectral",
			nota: "Elegante y fina, pensada para pantalla",
			respaldo: "serif",
			variable: false,
			pesoMinimo: 400,
			caras: estatica([
				[
					"",
					"normal",
					"400"
				],
				[
					"",
					"italic",
					"400"
				],
				[
					"",
					"normal",
					"700"
				],
				[
					"",
					"italic",
					"700"
				]
			])
		},
		{
			id: "alegreya",
			nombre: "Alegreya",
			nota: "Caligráfica y viva, de una diseñadora argentina",
			respaldo: "serif",
			variable: true,
			pesoMinimo: 400,
			caras: variable("", "", "400 900")
		},
		{
			id: "caslon",
			nombre: "Libre Caslon",
			nota: "La de los libros ingleses del siglo XVIII",
			respaldo: "serif",
			variable: false,
			pesoMinimo: 400,
			caras: estatica([
				[
					"",
					"normal",
					"400"
				],
				[
					"",
					"italic",
					"400"
				],
				[
					"",
					"normal",
					"700"
				]
			])
		},
		{
			id: "gentium",
			nombre: "Gentium Book",
			nota: "Muy legible, con los acentos de muchos idiomas",
			respaldo: "serif",
			variable: false,
			pesoMinimo: 400,
			caras: estatica([
				[
					"",
					"normal",
					"400"
				],
				[
					"",
					"italic",
					"400"
				],
				[
					"",
					"normal",
					"700"
				],
				[
					"",
					"italic",
					"700"
				]
			])
		},
		{
			id: "plex-serif",
			nombre: "IBM Plex Serif",
			nota: "Hermana de la letra de la interfaz",
			respaldo: "serif",
			variable: false,
			pesoMinimo: 400,
			caras: estatica([
				[
					"",
					"normal",
					"400"
				],
				[
					"",
					"italic",
					"400"
				],
				[
					"",
					"normal",
					"700"
				],
				[
					"",
					"italic",
					"700"
				]
			])
		},
		{
			id: "atkinson",
			nombre: "Atkinson Hyperlegible",
			nota: "Sin serifa, diseñada para baja visión",
			respaldo: "sans-serif",
			variable: true,
			pesoMinimo: 200,
			caras: variable("", "", "200 800")
		}
	];

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/tema-libro.ts
/**
	* Color con que se dibuja una marca de LÍNEA u ONDULADO.
	* Un amarillo de resaltador sirve como fondo, pero como línea fina sobre papel claro casi no
	* se ve: aquí se oscurece (o, de noche, se aclara) lo justo para que el trazo destaque (≥ 3:1).
	* El color guardado en la nota no cambia: solo cómo se dibuja.
	*/
	function trazoLegible(color, papel) {
		return asegurarContraste(color, [papel], 3);
	}
	/** trazoLegible con el papel del tema que esté puesto. */
	function colorDeTrazo(color) {
		const papel = temaActual()?.tokens.papel;
		return papel ? trazoLegible(color, papel) : color;
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/pez.ts
	const dias = [
		"uno",
		"dos",
		"tres",
		"cuatro",
		"cinco",
		"seis",
		"siete",
		"ocho",
		"nueve",
		"diez",
		"once",
		"doce",
		"trece",
		"catorce",
		"quince",
		"dieciséis",
		"diecisiete",
		"dieciocho",
		"diecinueve",
		"veinte",
		"veintiuno",
		"veintidós",
		"veintitrés",
		"veinticuatro",
		"veinticinco",
		"veintiséis",
		"veintisiete",
		"veintiocho",
		"veintinueve",
		"treinta",
		"treinta y uno"
	];
	function prepararPez(mapa, notas, aqui) {
		return {
			capitulos: mapa.capitulos.map(({ desde, hasta, etiqueta }, i) => ({
				desde,
				hasta,
				etiqueta,
				romano: romano(i + 1),
				i
			})),
			marcas: mapa.capitulos.flatMap((c, cap) => c.marcas.map((m) => {
				const original = notas.get(m.notaId);
				const color = m.color && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#edc74b";
				const tipo = m.tipo === "nota_margen" ? "margen" : m.tipo === "nota_capitulo" ? "capitulo" : m.tipo;
				return {
					id: m.notaId,
					cap,
					x: m.fraccion,
					tipo,
					color,
					trazo: colorDeTrazo(color),
					estilo: m.estilo === "linea" || m.estilo === "ondulado" ? m.estilo : "fondo",
					cita: original.ancla.cita,
					nota: sinMarkdown(original.contenido) || m.enCuaderno || "",
					aMano: m.aMano,
					manos: m.manos,
					original
				};
			})),
			aqui,
			cuaderno: mapa.cuaderno.filter((m) => m.deCapitulo === void 0).slice(0, 3).map((m) => {
				const fecha = new Date(m.creadoEn);
				return {
					iso: m.creadoEn,
					completa: fecha.toLocaleDateString("es-CO"),
					fecha: dias[fecha.getDate() - 1] + " " + fecha.toLocaleDateString("es-CO", { month: "short" }),
					id: m.notaId,
					texto: m.extracto ?? "",
					aMano: m.aMano
				};
			})
		};
	}
	function esc(t) {
		return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	}
	const letra = (id, corte) => `<span class="a-mano corte-${corte}" data-hoja="${esc(id)}" data-corte="${corte}">Escrita a mano</span>`;
	function onda(x1, y1, x2, y2, amp = 2, paso = 4) {
		const dx = x2 - x1, dy = y2 - y1, largo = Math.hypot(dx, dy), n = Math.max(2, Math.round(largo / paso));
		const nx = -dy / largo, ny = dx / largo;
		let d = `M${x1},${y1}`;
		for (let k = 1; k <= n; k++) {
			const t = k / n, s = (k % 2 ? 1 : -1) * amp;
			d += ` L${(x1 + dx * t + nx * s).toFixed(1)},${(y1 + dy * t + ny * s).toFixed(1)}`;
		}
		return d;
	}
	function miniatura(libro, abierto, w) {
		return `<svg width="${w}" height="16">${libro.capitulos.map((c) => `<rect x="${c.desde * w}" y="${c.i === abierto ? 2 : 6}" width="${Math.max(1, (c.hasta - c.desde) * w - 1)}" height="${c.i === abierto ? 12 : 4}" fill="${c.i === abierto ? "var(--acento)" : c.desde < libro.aqui ? "var(--tinta)" : "var(--borde)"}"/>`).join("")}</svg>`;
	}
	function hilo(xa, ya, xb, yb) {
		const dy = yb - ya;
		return `M${xa},${ya} C${xa + (xb - xa) * .35},${ya + dy * .35} ${xa + (xb - xa) * .9},${ya + dy * .6} ${xb},${yb}`;
	}
	/** Al acercar crece solo el largo de la espina: la letra se lee igual y caben más fichas. */
	function medidasPez(W, tel, zoom) {
		const x0 = (tel ? 150 : 236) + (tel ? 24 : 34), cola = tel ? 46 : 64;
		const util = (W - cola - x0) * zoom;
		return {
			x0,
			util,
			ancho: x0 + util + cola
		};
	}
	function dibujarPez(libro, W, H, tel, zoom = 1) {
		const cabezaW = tel ? 150 : 236;
		const { x0, util, ancho: anchoPez } = medidasPez(W, tel, zoom);
		const x1 = x0 + util;
		const y0 = Math.round(H * .53);
		const X = (f) => x0 + f * (x1 - x0);
		const xAqui = X(libro.aqui);
		let svg = "", html = "";
		const largoBarra = tel ? 23 : 34;
		const ladoMano = tel ? 13 : 16, celda = tel ? 26 : 32;
		const rotulo = largoBarra + ladoMano + (tel ? 5 : 6);
		const lejos = tel ? 60 : 86;
		const conFicha = (m) => !!m.nota || m.tipo === "margen" && !m.manos.length;
		const conBarra = libro.marcas.filter((m) => m.tipo !== "capitulo").sort((a, b) => a.x - b.x);
		const turnos = [
			0,
			0,
			0
		];
		const lados = conBarra.map((m) => m.tipo === "marcador" ? 1 : turnos[conFicha(m) ? 1 : m.manos.length ? 2 : 0]++ % 2 ? 1 : -1);
		let paso = tel ? 4.4 : 6.4;
		for (const c of libro.capitulos) for (const lado of [1, -1]) {
			const cuantas = conBarra.filter((m, i) => m.cap === c.i && lados[i] === lado).length;
			if (cuantas) paso = Math.max(2, Math.min(paso, (X(c.hasta) - X(c.desde) + 40) / cuantas));
		}
		const reparto = repartirBarras(conBarra.map((m) => X(m.x)), lados, paso, x0, x1);
		const barraDe = new Map(conBarra.map((m, i) => [m, reparto.barras[i]]));
		const grueso = Math.min(tel ? 1.5 : 2, reparto.paso * .5);
		svg += `<line x1="${x0}" y1="${y0}" x2="${xAqui}" y2="${y0}" stroke="var(--tinta)" stroke-width="${tel ? 2.6 : 3.4}" stroke-linecap="round"/>`;
		svg += `<line x1="${xAqui}" y1="${y0}" x2="${x1}" y2="${y0}" stroke="var(--tenue)" stroke-width="1.4" stroke-dasharray="2 5"/>`;
		const op = tel ? 26 : 40;
		svg += `<path d="M${x0 - 4},${y0 - op} Q${x0 + op * .55},${y0} ${x0 - 4},${y0 + op}" fill="none" stroke="var(--tinta)" stroke-width="1.6"/>`;
		const cola = tel ? 20 : 30;
		svg += `<path d="M${x1},${y0} L${x1 + cola},${y0 - cola * .8} M${x1},${y0} L${x1 + cola},${y0 + cola * .8}" stroke="var(--tenue)" stroke-width="1.4" stroke-dasharray="2 4" fill="none"/>`;
		libro.capitulos.forEach((c, i) => {
			const a = X(c.desde), b = X(c.hasta), leido = c.desde < libro.aqui;
			svg += `<line x1="${a}" y1="${y0 - (tel ? 5 : 7)}" x2="${a}" y2="${y0 + (tel ? 5 : 7)}" stroke="${leido ? "var(--tinta)" : "var(--tenue)"}" stroke-width="1.3" opacity="${leido ? 1 : .5}"/>`;
			const ancho = b - a;
			if (ancho > Math.max(tel ? 20 : 24, c.romano.length * 6)) html += `<span class="num" style="left:${(a + b) / 2}px; top:${y0 + rotulo}px; opacity:${leido ? 1 : .5}">${c.romano}</span>`;
			html += `<button class="vertebra-zona" data-abrir="${i}" title="Abrir el capítulo ${c.romano}" style="left:${a}px; width:${ancho}px; top:${y0 - (tel ? 46 : 70)}px; height:${tel ? 92 : 140}px"></button>`;
		});
		const vivo = (m) => `color-mix(in oklab, ${m.color} 65%, ${m.trazo})`;
		const enGota = /* @__PURE__ */ new Set();
		for (const lado of [1, -1]) {
			const hilera = new Hilera(celda, 0, x0 - celda / 2, anchoPez - 8);
			const puestos = [];
			conBarra.forEach((m) => {
				const barra = barraDe.get(m);
				if (barra.lado !== lado) return;
				m.manos.forEach((mano) => {
					if (hilera.probar(barra.x - celda / 2).desvio > celda * 1.05) {
						enGota.add(m);
						return;
					}
					hilera.poner(barra.x - celda / 2);
					puestos.push({
						m,
						mano,
						x: barra.x
					});
				});
			});
			const dentro = 8, alto = lejos - largoBarra + dentro;
			const top = lado < 0 ? y0 - lejos : y0 + largoBarra - dentro;
			hilera.posiciones().forEach((x, i) => {
				const { m, mano, x: xBarra } = puestos[i], centro = x + celda / 2;
				if (Math.abs(centro - xBarra) > 3) svg += `<path class="tallo" d="M${xBarra},${y0 + lado * (largoBarra - 1)} L${centro},${y0 + lado * (largoBarra + 6)}" stroke="var(--tinta)" stroke-width="1" fill="none"/>`;
				html += `<button class="simbolo ${lado > 0 ? "abajo" : ""}" data-saltar="${esc(m.id)}" data-mano="${mano}" aria-label="${esc(nombreDeMano(mano, m.cita))}" style="left:${x}px; top:${top}px; width:${celda}px; height:${alto}px">${simbolo(mano)}</button>`;
			});
		}
		const barras = conBarra.map((m) => {
			const { x, lado } = barraDe.get(m);
			const gota = enGota.has(m) ? `<circle class="gota" cx="${x}" cy="${y0 + lado * largoBarra}" r="${tel ? 2 : 2.8}" fill="var(--tinta)"/>` : "";
			if (m.tipo === "marcador") {
				const w = grueso + (tel ? 2 : 3), h = largoBarra - 1;
				return `<path class="cinta" d="M${x - w / 2},${y0 + 1} h${w} v${h} l${-w / 2},${-w * .7} l${-w / 2},${w * .7} Z" fill="var(--acento)"/>` + gota;
			}
			const margen = m.tipo === "margen";
			return `<line class="barra-nota" x1="${x}" y1="${y0 + lado * (tel ? 2 : 3)}" x2="${x}" y2="${y0 + lado * largoBarra}" stroke="${margen ? "var(--tinta)" : vivo(m)}" stroke-width="${grueso}" stroke-linecap="round"/>` + (margen ? `<circle cx="${x}" cy="${y0}" r="${tel ? 2.6 : 3.4}" fill="var(--papel)" stroke="var(--tinta)" stroke-width="1.4"/>` : "") + gota;
		}).join("");
		const carriles = tel || H < 460 ? 1 : 2;
		const entre = tel ? 8 : 12, sep = tel ? 4 : 6;
		const cerca = Math.min(1, (zoom - 1) / 3);
		const libre = (Math.min(y0 - (tel ? 26 : 40), H - y0 - (tel ? 26 : 40)) - lejos) / carriles - entre;
		const crecer = (de, a) => Math.round(de + (Math.max(de, a) - de) * cerca);
		const cw = crecer(tel ? 96 : 140, tel ? 168 : 210), ch = crecer(tel ? 32 : 44, Math.min(libre, tel ? 92 : 120));
		const cuerpo = crecer(tel ? 105 : 120, tel ? 125 : 135) / 10;
		const notas = conBarra.filter(conFicha);
		const filas = Array.from({ length: carriles * 2 }, (_, i) => ({
			lado: i % 2 ? 1 : -1,
			carril: i >> 1,
			notas: [],
			hilera: new Hilera(cw, sep, x0, anchoPez - 8)
		}));
		const sobran = /* @__PURE__ */ new Set();
		notas.forEach((m) => {
			const barra = barraDe.get(m);
			const ideal = barra.x - cw / 2;
			let mejor = filas[0], menor = 1e400;
			for (const f of filas) {
				const { desvio } = f.hilera.probar(ideal);
				if (desvio > cw * 1.25) continue;
				const coste = desvio + f.carril * 24 + (f.lado === barra.lado ? 0 : cw * 2);
				if (coste < menor) {
					menor = coste;
					mejor = f;
				}
			}
			if (menor === 1e400) {
				sobran.add(m.cap);
				return;
			}
			mejor.hilera.poner(ideal);
			mejor.notas.push(m);
		});
		filas.forEach(({ lado, carril, hilera, notas }) => hilera.posiciones().forEach((x, i) => {
			const m = notas[i];
			const dist = lejos + carril * (ch + entre);
			const top = lado < 0 ? y0 - dist - ch : y0 + dist;
			const yAncla = lado < 0 ? top + ch : top;
			const barra = barraDe.get(m);
			const xm = barra.x, ym = barra.lado === lado ? y0 + lado * largoBarra : y0;
			const c = m.tipo === "margen" ? "var(--tinta)" : m.tipo === "marcador" ? "var(--acento)" : m.color;
			svg += `<path class="hilo-nota" d="${hilo(xm, ym, amarre(xm, x, cw, 8), yAncla)}" stroke="${m.tipo === "subrayado" ? m.trazo : c}" stroke-width="1" fill="none" opacity=".8"/>`;
			const clase = m.tipo === "margen" ? "margen" : m.tipo === "marcador" ? "marcador" : "";
			html += `<button class="fichita ${clase}" data-saltar="${esc(m.id)}" style="left:${x}px; top:${top}px; width:${cw}px; height:${ch}px; font-size:${cuerpo}px; --c:${c}">${esc(m.nota)}</button>`;
		}));
		svg += barras;
		let finChip = -1e9;
		const chipW = tel ? 58 : 76;
		[...sobran].sort((a, b) => a - b).forEach((ci) => {
			const c = libro.capitulos[ci], x = Math.max(x0, (X(c.desde) + X(c.hasta)) / 2 - chipW / 2);
			if (x < finChip + 6) return;
			finChip = x + chipW;
			const top = y0 - lejos - carriles * (ch + entre) - (tel ? 22 : 30);
			html += `<button class="fichita apilada" data-abrir="${ci}" style="left:${x}px; top:${Math.max(4, top)}px; width:${chipW}px; height:${tel ? 18 : 22}px">más notas</button>`;
		});
		let finPestana = -1e400;
		libro.marcas.filter((m) => m.tipo === "capitulo").forEach((m) => {
			const c = libro.capitulos[m.cap], centro = (X(c.desde) + X(c.hasta)) / 2, aTinta = m.manos.length > 0;
			const ancho = Math.min(tel ? 90 : 150, Math.max(aTinta ? celda : tel ? 14 : 18, X(c.hasta) - X(c.desde) - 4));
			const x = Math.max(centro, finPestana + 2 + ancho / 2);
			finPestana = x + ancho / 2;
			const texto = esc(m.nota), nombre = aTinta ? esc(nombreDeMano("capitulo", m.nota)) : texto;
			const cabe = ancho > (aTinta ? 60 : 40) && texto ? `<span>${texto}</span>` : "";
			html += `<button class="pestana-cap${aTinta ? " a-tinta" : ""}" data-saltar="${esc(m.id)}" aria-label="${nombre}" title="${texto}" style="left:${x}px; top:${H - (tel ? 20 : 30)}px; width:${ancho}px">${aTinta ? simbolo("capitulo") : ""}${cabe || (aTinta ? "" : "&nbsp;")}</button>`;
			svg += `<path d="M${centro},${y0 + rotulo + (tel ? 12 : 14)} L${x},${H - (tel ? 20 : 30)}" stroke="var(--borde)" stroke-width="1" stroke-dasharray="1 3" fill="none"/>`;
		});
		svg += `<line x1="${xAqui}" y1="${y0 - (tel ? 14 : 20)}" x2="${xAqui}" y2="${y0 + (tel ? 14 : 20)}" stroke="var(--acento)" stroke-width="2"/>`;
		html += `<span class="aqui" style="left:${xAqui}px; top:${y0 - rotulo - (tel ? 15 : 19)}px">Estás aquí</span>`;
		const entradas = libro.cuaderno.slice(0, tel ? 2 : 3);
		html += `<div class="cabeza" role="button" tabindex="0" data-cuaderno style="left:${tel ? 12 : 18}px; width:${cabezaW}px; top:${y0}px; transform:translateY(-50%)">
    <small>Cuaderno del libro</small>
    ${entradas.length ? entradas.map((e) => `<p><time datetime="${esc(e.iso)}" title="${esc(e.completa)}">${e.fecha}</time>${e.aMano ? simbolo("libro", nombreDeMano("libro")) : ""}${esc(e.texto)}</p>`).join("") : `<p style="font-style:italic;color:var(--tenue)">Aquí irá lo que pienses del libro entero.</p>`}
  </div>`;
		if (!libro.marcas.length) html += `<div class="vacio-msg" style="left:${(x0 + x1) / 2}px;width:${x1 - x0}px; top:${y0 - (tel ? 90 : 110)}px">La espina crece con lo que subrayes.<br>Cada nota será una barra.</div>`;
		return `<div class="pez" style="position:relative;width:${anchoPez}px;height:${H}px"><svg aria-hidden="true" width="${anchoPez}" height="${H}">${svg}</svg>${html}</div>`;
	}
	/** `corte`: «ficha» resume; «leer» y «hoja» llevan la cita completa y todas las páginas a mano. */
	function contenidoFicha(m, tel, corte = "ficha") {
		const completo = corte !== "ficha";
		const hoja = m.aMano ? letra(m.id, corte) : "";
		const q = m.nota && `<span class="q">${esc(m.nota)}</span>`;
		if (m.tipo === "capitulo") return `<span class="rotulo">Nota del capítulo</span>${q}${hoja}`;
		if (m.tipo === "marcador") return `<span class="rotulo">Esquina doblada</span>${q}${hoja}`;
		if (m.tipo === "margen") return `<span class="rotulo">Al margen</span>${q}${hoja}`;
		const limite = tel ? PERFIL.telefono.corte : PERFIL.grande.corte;
		const cita = completo ? esc(m.cita) : comienzoYFinal(m.cita, limite).map(esc).join(" <span class=\"salto-texto\">…</span> ");
		return `<span class="q ${m.estilo}">${cita}</span>${m.nota ? `<span class="n">${esc(m.nota)}</span>` : ""}${hoja}`;
	}
	function trazosCapitulo(plano, marcas, paginas, tel) {
		const { inicio: x0, eje: yE } = plano;
		const x1 = x0 + plano.util;
		const cw = tel ? PERFIL.telefono.ancho : PERFIL.grande.ancho;
		let svg = "";
		svg += `<line x1="${x0 - 30}" y1="${yE}" x2="${x1 + 30}" y2="${yE}" stroke="var(--tinta)" stroke-width="${tel ? 2.6 : 3.4}"/>`;
		for (let p = 0; p <= paginas; p++) {
			const x = x0 + p / paginas * (x1 - x0);
			svg += `<line x1="${x}" y1="${yE - 3}" x2="${x}" y2="${yE + 3}" stroke="var(--tenue)" stroke-width="1"/>`;
		}
		plano.tramos.forEach(({ id, y, a, b }) => {
			const m = marcas.get(id);
			svg += "<g class=\"tramo\">";
			if (m.estilo === "ondulado") svg += `<path d="${onda(a, y, b, y, 1.3, 3)}" stroke="${m.trazo}" stroke-width="1.3" fill="none"/>`;
			else svg += `<line x1="${a}" y1="${y}" x2="${b}" y2="${y}" stroke="${m.estilo === "fondo" ? m.color : m.trazo}" stroke-width="${m.estilo === "fondo" ? 3.6 : 1.4}" stroke-linecap="round"/>`;
			svg += "</g>";
		});
		plano.fichas.forEach((f) => {
			const m = marcas.get(f.id);
			const yAncla = f.arriba ? f.top + f.alto : f.top;
			const xa = f.centro, ya = f.origen;
			const xb = amarre(xa, f.x, cw, PERFIL.amarre);
			const color = m.tipo === "subrayado" ? m.trazo : m.tipo === "marcador" ? "var(--acento)" : "var(--tinta)";
			svg += `<path class="hilo" d="${hilo(xa, ya, xb, yAncla)}" stroke="${color}" stroke-width="1" fill="none" opacity=".7"/>`;
			if (m.tipo === "margen") svg += `<circle cx="${xa}" cy="${yE}" r="${tel ? 3 : 4}" fill="var(--papel)" stroke="var(--tinta)" stroke-width="1.4"/>`;
			if (m.tipo === "marcador") {
				const w = tel ? 6 : 8;
				svg += `<path d="M${xa - w / 2},${yE + 2} h${w} v${w * 2.2} l${-w / 2},${-w * .7} l${-w / 2},${w * .7} Z" fill="var(--acento)"/>`;
			}
		});
		return `<svg aria-hidden="true" width="${plano.ancho}" height="${plano.alto}">${svg}</svg>`;
	}

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/espina.ts
	const AVISO_GIRAR_MS = 4e3;
	const ZOOM_LIBRO = 12;
	const ZOOM_CAPITULO = 2.5;
	const PASO_TECLA = 1.3;
	var Espina = class {
		lector;
		elegir;
		cuaderno;
		irACapitulo;
		dialogo = document.querySelector("#espina");
		pantalla = this.dialogo.querySelector(".pantalla");
		lienzo = this.dialogo.querySelector(".lienzo");
		girar = this.dialogo.querySelector(".girar");
		esperaGirar;
		libro;
		capitulo;
		relato = false;
		tel = false;
		cancelar;
		cerrarFicha;
		medidas;
		vista;
		animacion = 0;
		sitioLibro = {
			zoom: 1,
			x: 0
		};
		sitioCapitulo;
		letra;
		notas = /* @__PURE__ */ new Map();
		nota = (id) => this.notas.get(id);
		constructor(lector, elegir, cuaderno, irACapitulo, escritas) {
			this.lector = lector;
			this.elegir = elegir;
			this.cuaderno = cuaderno;
			this.irACapitulo = irACapitulo;
			this.letra = new LetraAMano(escritas);
			this.dialogo.onkeydown = (ev) => {
				ev.stopPropagation();
				const destino = ev.target;
				if (ev.key === "Escape") {
					ev.preventDefault();
					this.retroceder();
				} else if ((ev.key === "Enter" || ev.key === " ") && destino.matches("[role=\"button\"]")) {
					ev.preventDefault();
					destino.click();
				} else if (this.vista && [
					"+",
					"=",
					"-",
					"0"
				].includes(ev.key)) {
					ev.preventDefault();
					const { el, zoom } = this.vista;
					this.irAZoom(ev.key === "0" ? 1 : zoom() * (ev.key === "-" ? 1 / PASO_TECLA : PASO_TECLA), el.clientWidth / 2, el.clientHeight / 2);
				}
			};
			this.dialogo.oncancel = (ev) => {
				ev.preventDefault();
				this.cerrar();
			};
			this.dialogo.onclick = (ev) => this.tocar(ev.target);
			let espera = 0;
			window.addEventListener("resize", () => {
				if (!this.dialogo.open) return;
				clearTimeout(espera);
				espera = window.setTimeout(() => {
					if (!this.dialogo.open) return;
					this.reiniciarMedidas();
					this.dibujar();
				}, 80);
			});
		}
		abrir(titulo, mapa, notas) {
			this.dialogo.querySelector(".titulo").textContent = titulo;
			this.dialogo.showModal();
			this.girar.hidden = false;
			clearTimeout(this.esperaGirar);
			this.esperaGirar = setTimeout(() => {
				this.girar.hidden = true;
			}, AVISO_GIRAR_MS);
			this.lector.caracteresDelLibro();
			this.actualizar(mapa, notas);
		}
		actualizar(mapa, notas) {
			if (!this.dialogo.open) return;
			this.notas = notas;
			this.libro = prepararPez(mapa, notas, this.lector.fraccionActual);
			if (this.capitulo) this.capitulo = this.libro.capitulos[this.capitulo.i];
			this.reiniciarMedidas();
			this.dibujar();
		}
		/** Un paso atrás. Lo comparten Esc y el botón Atrás de Android. */
		retroceder() {
			if (!this.dialogo.open) return false;
			if (this.cerrarFicha) this.cerrarFicha();
			else if (this.capitulo) this.todo();
			else this.cerrar();
			return true;
		}
		reiniciarMedidas() {
			this.cancelar?.abort();
			this.medidas = void 0;
			this.cerrarFicha = void 0;
		}
		cerrar() {
			if (!this.dialogo.open) return;
			clearTimeout(this.esperaGirar);
			this.reiniciarMedidas();
			this.libro = this.capitulo = this.vista = this.sitioCapitulo = void 0;
			this.sitioLibro = {
				zoom: 1,
				x: 0
			};
			this.lienzo.replaceChildren();
			this.letra.vaciar();
			this.dialogo.close();
		}
		/** Acerca en unos pocos pasos, para no perder de vista dónde se estaba. */
		irAZoom(hasta, x, y) {
			const vista = this.vista;
			if (!vista) return;
			cancelAnimationFrame(this.animacion);
			const desde = vista.zoom();
			const dura = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180;
			const inicio = performance.now();
			const paso = (ahora) => {
				if (this.vista !== vista) return;
				const t = dura ? Math.min(1, Math.max(0, ahora - inicio) / dura) : 1;
				vista.acercar(desde * (hasta / desde) ** (1 - (1 - t) ** 2), x, y);
				if (t < 1) this.animacion = requestAnimationFrame(paso);
			};
			paso(inicio);
		}
		hacerLibre(vista) {
			this.vista = vista;
			lienzoLibre(vista.el, () => this.dialogo.classList.contains("vertical"), (factor, en) => {
				cancelAnimationFrame(this.animacion);
				vista.acercar(vista.zoom() * factor, en.x, en.y);
			});
		}
		todo() {
			const indice = this.capitulo?.i;
			this.capitulo = void 0;
			this.reiniciarMedidas();
			this.dibujar();
			this.lienzo.querySelector(`.vertebra-zona[data-abrir="${indice}"]`)?.focus();
		}
		/** Al capítulo de al lado, desde su principio. En los extremos no hace nada. */
		pasar(paso) {
			const otro = this.capitulo && this.libro?.capitulos[this.capitulo.i + paso];
			if (!otro) return;
			this.vista = this.sitioCapitulo = void 0;
			this.capitulo = otro;
			this.reiniciarMedidas();
			this.dibujar();
			this.lienzo.querySelector(`[data-paso="${paso}"]`)?.focus();
		}
		tocar(el) {
			if (el.closest(".volver-cajon")) return this.cerrar();
			if (el.closest(".girar")) {
				this.girar.hidden = true;
				return;
			}
			if (el.closest(".mini")) return this.todo();
			const paso = el.closest("[data-paso]")?.dataset.paso;
			if (paso) return this.pasar(Number(paso));
			if (el.closest("[data-ir-capitulo]")) {
				if (this.capitulo) this.irACapitulo(this.capitulo.desde);
				return;
			}
			if (el.closest("[data-cuaderno]")) return this.cuaderno();
			const abrir = el.closest("[data-abrir]")?.dataset.abrir;
			if (abrir !== void 0) {
				this.capitulo = this.libro?.capitulos[Number(abrir)];
				this.relato = false;
				this.dibujar();
				this.lienzo.querySelector(".mini")?.focus();
				return;
			}
			const modo = el.closest("[data-modo-cap]")?.dataset.modoCap;
			if (modo) {
				this.relato = modo === "leer";
				this.dibujar();
				this.lienzo.querySelector(".modo-cap .activo")?.focus();
				return;
			}
			const salto = el.closest("[data-saltar]")?.dataset.saltar;
			if (salto) return this.elegir(salto);
			if (el.closest(".desplegada") && !el.closest(".cerrar")) return;
			if (this.cerrarFicha) return this.cerrarFicha();
			const ficha = el.closest("[data-ficha]");
			const marca = ficha && this.libro?.marcas.find((m) => m.id === ficha.dataset.ficha);
			if (ficha && marca) this.desplegar(ficha, marca);
		}
		dibujar() {
			const libro = this.libro;
			if (!libro) return;
			this.cerrarFicha = void 0;
			this.vista?.recordar();
			this.vista = void 0;
			const { clientWidth: w, clientHeight: h } = this.dialogo;
			const W = Math.max(w, h), alto = Math.min(w, h);
			this.tel = W < 900;
			this.dialogo.classList.toggle("vertical", h > w);
			this.dialogo.style.setProperty("--ancho", w + "px");
			this.pantalla.classList.toggle("tel", this.tel);
			this.pantalla.style.width = W + "px";
			this.pantalla.style.height = alto + "px";
			const H = this.lienzo.clientHeight;
			if (!this.capitulo) {
				this.dibujarLibro(libro, W, H);
				return;
			}
			const c = this.capitulo;
			const marcas = libro.marcas.filter((m) => m.cap === c.i || m.tipo === "subrayado" && m.cap < c.i && m.original.ancla?.continuaciones?.length && (m.original.ancla.fraccionFin ?? 0) > c.desde);
			const flecha = (paso, nombre, signo) => `<button data-paso="${paso}" aria-label="${nombre}" title="${nombre}" aria-disabled="${!libro.capitulos[c.i + paso]}">${signo}</button>`;
			this.lienzo.innerHTML = `<div class="paso-cap" role="group" aria-label="Capítulos">
        ${flecha(-1, "Capítulo anterior", "‹")}
        <button class="mini" title="Volver a todo el libro"><small>Todo el libro</small>${miniatura(libro, c.i, this.tel ? 110 : 160)}</button>
        ${flecha(1, "Capítulo siguiente", "›")}
      </div>
      <div class="acciones-cap">
        <button data-ir-capitulo>Ir al capítulo</button>
        <div class="modo-cap" role="group" aria-label="Vista del capítulo">
          <button data-modo-cap="espina" aria-pressed="${!this.relato}" class="${this.relato ? "" : "activo"}">Espina</button>
          <button data-modo-cap="leer" aria-pressed="${this.relato}" class="${this.relato ? "activo" : ""}">Leer</button>
        </div>
      </div>
      <div class="preparando" role="status">Abriendo el capítulo ${c.romano}…</div>`;
			const espera = this.lienzo.querySelector(".preparando");
			if (!this.medidas) {
				this.cancelar = new AbortController();
				this.medidas = Promise.all([this.lector.caracteresDelLibro(), this.lector.paginasDeCapitulo(c.desde, c.hasta, marcas.map((m) => m.original), this.cancelar.signal)]);
			}
			const aMano = this.letra.preparar(marcas.filter((m) => m.aMano).map((m) => m.original), this.relato ? "leer" : "ficha");
			Promise.all([
				this.medidas,
				document.fonts.ready,
				aMano
			]).then(([[longitud, paginas]]) => {
				if (!espera.isConnected) return;
				espera.remove();
				if (this.relato) this.leer(c, marcas, paginas);
				else this.acomodar(c, marcas, paginas, longitud, W, H);
			});
		}
		dibujarLibro(libro, W, H) {
			const tel = this.tel;
			const el = document.createElement("div");
			el.className = "abierto todo";
			el.tabIndex = -1;
			this.lienzo.replaceChildren(el);
			let zoom = this.sitioLibro.zoom;
			const pintar = () => {
				const conFoco = el.contains(document.activeElement);
				el.innerHTML = dibujarPez(libro, W, H, tel, zoom);
				this.letra.colocar(el, this.nota);
				if (conFoco) el.focus({ preventScroll: true });
			};
			const enEspina = (x) => {
				const { x0, util } = medidasPez(W, tel, zoom);
				return (el.scrollLeft + x - x0) / util;
			};
			const poner = (fraccion, x) => {
				const { x0, util } = medidasPez(W, tel, zoom);
				el.scrollLeft = x0 + fraccion * util - x;
			};
			pintar();
			if (zoom > 1) poner(this.sitioLibro.x, W / 2);
			this.hacerLibre({
				el,
				zoom: () => zoom,
				acercar: (nuevo, x) => {
					nuevo = Math.max(1, Math.min(ZOOM_LIBRO, nuevo));
					if (nuevo === zoom) return;
					const fraccion = enEspina(x);
					zoom = nuevo;
					pintar();
					poner(fraccion, x);
				},
				recordar: () => {
					this.sitioLibro = {
						zoom,
						x: enEspina(W / 2)
					};
				}
			});
		}
		leer(c, marcas, { total, paginas }) {
			const nombre = esc(c.etiqueta || c.romano);
			const titulo = /^cap[ií]tulo\s/i.test(nombre) ? nombre : `<small>Capítulo ${c.romano}</small>${nombre}`;
			const nota = marcas.filter((m) => m.tipo === "capitulo").map((m) => `<p class="del-cap" role="button" tabindex="0" data-saltar="${esc(m.id)}">${contenidoFicha(m, this.tel, "leer")}</p>`).join("");
			const entradas = marcas.filter((m) => m.tipo !== "capitulo").map((m) => {
				const relativa = (m.x - c.desde) / (c.hasta - c.desde);
				const pagina = paginas.get(m.id) ?? (total ? Math.max(1, Math.round(relativa * total)) : "");
				return `<button class="entrada ${m.tipo}" data-saltar="${esc(m.id)}" style="--c:${m.color};--t:${m.trazo}">
        <span class="pag">${pagina}</span><span class="cuerpo">${contenidoFicha(m, this.tel, "leer")}</span>
      </button>`;
			}).join("");
			this.lienzo.insertAdjacentHTML("afterbegin", `<div class="leer" tabindex="0"><div class="col">
      <h2>${titulo}</h2>${nota}${entradas}</div></div>`);
			this.letra.colocar(this.lienzo, this.nota);
		}
		acomodar(c, marcas, paginacion, longitud, W, H) {
			const tel = this.tel;
			const { ancho, inicio } = tel ? PERFIL.telefono : PERFIL.grande;
			const vista = document.createElement("div");
			vista.className = "abierto";
			vista.tabIndex = 0;
			const lamina = document.createElement("div");
			lamina.className = "lamina";
			const porId = new Map(marcas.map((m) => [m.id, m]));
			const fichas = marcas.map((m) => {
				const el = document.createElement("div");
				el.className = "ficha-cita " + m.tipo;
				el.dataset.ficha = m.id;
				el.tabIndex = 0;
				el.setAttribute("role", "button");
				el.style.width = (m.tipo === "capitulo" ? inicio - 30 : ancho) + "px";
				el.style.setProperty("--c", m.color);
				el.style.setProperty("--t", m.trazo);
				el.innerHTML = contenidoFicha(m, tel);
				lamina.append(el);
				return {
					el,
					m
				};
			});
			const mesa = document.createElement("div");
			mesa.className = "mesa";
			mesa.append(lamina);
			vista.append(mesa);
			this.lienzo.prepend(vista);
			this.letra.colocar(lamina, this.nota);
			const elementos = new Map(fichas.map(({ el, m }) => [m.id, el]));
			const notas = fichas.filter((f) => f.m.tipo === "capitulo").map(({ el }) => ({
				el,
				alto: el.offsetHeight + 8
			}));
			const relativo = (f) => Math.min(1, Math.max(0, (f - c.desde) / (c.hasta - c.desde)));
			const medidas = fichas.filter((f) => f.m.tipo !== "capitulo").map(({ el, m }) => ({
				id: m.id,
				alto: el.offsetHeight,
				inicio: relativo(m.x),
				fin: m.tipo === "subrayado" ? relativo(finDeTramo(m.original.ancla, longitud)) : void 0
			}));
			const plano = acomodarFichas(medidas, W, H, tel, notas.reduce((s, f) => s + f.alto, 0));
			lamina.style.width = plano.ancho + "px";
			lamina.style.height = plano.alto + "px";
			for (const f of plano.fichas) {
				const el = elementos.get(f.id);
				el.style.left = f.x + "px";
				el.style.top = f.top + "px";
			}
			let y = plano.eje + (tel ? 14 : 22);
			for (const f of notas) {
				f.el.style.left = "12px";
				f.el.style.top = y + "px";
				y += f.alto;
			}
			lamina.insertAdjacentHTML("afterbegin", trazosCapitulo(plano, porId, Math.max(1, paginacion.total), tel) + `<div class="titulo-cap" style="left:14px;top:${plano.eje - (tel ? 60 : 80)}px"><small>Capítulo</small>${c.romano}</div>`);
			const lejos = Math.min(1, vista.clientWidth / plano.ancho, vista.clientHeight / plano.alto);
			let zoom = 1, margenX = 0, margenY = 0;
			const ampliar = (nuevo) => {
				zoom = Math.max(lejos, Math.min(ZOOM_CAPITULO, nuevo));
				const ancho = Math.max(vista.clientWidth, plano.ancho * zoom);
				const alto = Math.max(vista.clientHeight, plano.alto * zoom);
				margenX = (ancho - plano.ancho * zoom) / 2;
				margenY = (alto - plano.alto * zoom) / 2;
				mesa.style.width = ancho + "px";
				mesa.style.height = alto + "px";
				lamina.style.transform = `translate(${margenX}px, ${margenY}px) scale(${zoom})`;
				lamina.querySelector(".desplegada")?.style.setProperty("--zoom", String(zoom));
			};
			const enLamina = (x, y) => ({
				x: (vista.scrollLeft + x - margenX) / zoom,
				y: (vista.scrollTop + y - margenY) / zoom
			});
			const poner = (p, x, y) => {
				vista.scrollLeft = margenX + p.x * zoom - x;
				vista.scrollTop = margenY + p.y * zoom - y;
			};
			const cx = vista.clientWidth / 2, cy = vista.clientHeight / 2;
			const sitio = this.sitioCapitulo;
			ampliar(sitio?.i === c.i ? sitio.zoom : 1);
			if (sitio?.i === c.i) poner({
				x: plano.inicio + sitio.x * plano.util,
				y: plano.eje + sitio.y
			}, cx, cy);
			else poner({
				x: (plano.fichas[0]?.x ?? 0) - (tel ? 150 : 230),
				y: plano.eje
			}, 0, H / 2);
			const libre = {
				el: vista,
				zoom: () => zoom,
				acercar: (nuevo, x, y) => {
					const p = enLamina(x, y);
					ampliar(nuevo);
					poner(p, x, y);
				},
				recordar: () => {
					const p = enLamina(vista.clientWidth / 2, vista.clientHeight / 2);
					this.sitioCapitulo = {
						i: c.i,
						zoom,
						x: (p.x - plano.inicio) / plano.util,
						y: p.y - plano.eje
					};
				}
			};
			this.hacerLibre(libre);
			vista.ondblclick = (ev) => {
				if (ev.target.closest("[data-ficha]")) return;
				const r = vista.getBoundingClientRect();
				const girada = this.dialogo.classList.contains("vertical");
				this.irAZoom(zoom > lejos * 1.05 ? lejos : 1, girada ? ev.clientY - r.top : ev.clientX - r.left, girada ? r.right - ev.clientX : ev.clientY - r.top);
			};
		}
		desplegar(el, marca) {
			const lamina = el.parentElement;
			const vista = lamina.closest(".abierto");
			const mesa = lamina.parentElement;
			const zoom = this.vista?.zoom() ?? 1;
			const real = Math.max(1, zoom);
			const antes = el.style.cssText;
			const contenido = [...el.childNodes];
			const ancho = Math.min(this.tel ? 360 : 460, (vista.clientWidth - 40) / real);
			const margenX = (mesa.clientWidth - lamina.clientWidth * zoom) / 2;
			const margenY = (mesa.clientHeight - lamina.clientHeight * zoom) / 2;
			const entre = (min, v, max) => Math.max(min, Math.min(max, v));
			const izquierda = entre(10, margenX + (el.offsetLeft + el.offsetWidth / 2) * zoom - ancho * real / 2, mesa.clientWidth - ancho * real - 10);
			const arribaFicha = margenY + el.offsetTop * zoom;
			el.classList.add("desplegada");
			lamina.classList.add("con-desplegada");
			el.style.setProperty("--zoom", String(zoom));
			el.style.width = ancho + "px";
			el.style.left = (izquierda - margenX) / zoom + "px";
			el.style.maxHeight = Math.max(112, (vista.clientHeight - 86) / real) + "px";
			el.removeAttribute("role");
			el.innerHTML = contenidoFicha(marca, this.tel, "hoja") + `<div class="acciones"><button class="cerrar">Cerrar</button><button class="ir" data-saltar="${esc(marca.id)}">Ir al pasaje</button></div>`;
			const situar = () => {
				const alto = el.offsetHeight * real;
				const arriba = entre(66, arribaFicha, mesa.clientHeight - alto - 12);
				el.style.top = (arriba - margenY) / zoom + "px";
				vista.scrollLeft = Math.min(izquierda - 12, Math.max(vista.scrollLeft, izquierda + ancho * real + 12 - vista.clientWidth));
				vista.scrollTop = Math.min(arriba - 66, Math.max(vista.scrollTop, arriba + alto + 12 - vista.clientHeight));
			};
			situar();
			el.querySelector("button").focus({ preventScroll: true });
			const cerrar = this.cerrarFicha = () => {
				this.cerrarFicha = void 0;
				el.classList.remove("desplegada");
				lamina.classList.remove("con-desplegada");
				el.style.cssText = antes;
				el.setAttribute("role", "button");
				el.replaceChildren(...contenido);
				el.focus({ preventScroll: true });
			};
			if (marca.aMano) this.letra.colocar(el, this.nota).then(() => {
				if (this.cerrarFicha === cerrar) situar();
			});
		}
	};

// ../../../../../Users/Juan David Garro/AppData/Local/Temp/claude/s/108102279188/scratchpad/pez/src/demo.ts
	const citas = [
		"Frisaba la edad de nuestro hidalgo con los cincuenta años",
		"Llaneza, muchacho, no te encumbres, que toda afectación es mala",
		"la libertad, Sancho, es uno de los más preciosos dones que a los hombres dieron los cielos",
		"cada uno es hijo de sus obras",
		"el que lee mucho y anda mucho, ve mucho y sabe mucho"
	];
	const textos = [
		"Lo decía mi abuelo, casi igual.",
		"Aquí empieza la locura de verdad.",
		"¿Y Sancho qué piensa de esto?",
		"Volver a este pasaje con calma."
	];
	const colores = [
		"#edc74b",
		"#f09a8f",
		"#8fbfe6",
		"#9ad08a",
		"#c3a4e8"
	];
	let semilla = 1;
	const azar = () => (semilla = semilla * 16807 % 0x7fffffff) / 0x7fffffff;
	function libro(caso) {
		semilla = 7;
		const n = caso === "largo" ? 52 : 14;
		let f = 0;
		const pesos = Array.from({ length: n }, () => .5 + azar()), total = pesos.reduce((a, b) => a + b);
		const capitulos = pesos.map((p, i) => {
			const c = {
				etiqueta: `Capítulo ${i + 1}`,
				fraccion: f,
				href: ""
			};
			f += p / total;
			return c;
		});
		const notas = [], tinta = /* @__PURE__ */ new Set();
		let k = 0;
		const poner = (tipo, fraccion, contenido = "", mano = "") => {
			const id = "n" + k++, dia = String(1 + k % 27).padStart(2, "0");
			const nota = {
				id,
				libroId: "q",
				autor: "yo",
				dispositivoId: "d",
				tipo,
				contenido,
				etiquetas: [],
				enlaces: [],
				color: colores[k % 5],
				estilo: "fondo",
				ancla: {
					cfi: "x",
					fraccion,
					fraccionFin: fraccion + .002,
					cita: citas[k % 5],
					prefijo: "",
					sufijo: ""
				},
				creadoEn: `2026-12-${dia}T10:00:00Z`,
				actualizadoEn: "",
				version: 1,
				borrado: false,
				schemaVersion: 1
			};
			notas.push(nota);
			if (mano === "suelta" || mano === "todas") tinta.add(id);
			for (const donde of ["capitulo", "libro"]) if (mano === donde || mano === "todas") {
				const entrada = {
					...nota,
					id: id + donde,
					tipo: "nota_libro",
					contenido: "",
					enlaces: [id],
					...donde === "capitulo" && { capituloCfi: "c" }
				};
				notas.push(entrada);
				tinta.add(entrada.id);
			}
			return id;
		};
		if (caso === "apretado") {
			poner("subrayado", .1, "", "todas");
			for (let i = 0; i < 6; i++) poner("subrayado", .3 + i * .001, "", MANOS[i % 3]);
			for (let i = 0; i < 26; i++) poner("subrayado", .42 + i * .006, i % 4 ? "" : textos[i % 4], i % 2 ? MANOS[i % 3] : "");
		} else {
			for (let i = 0; i < 30; i++) {
				const que = azar();
				poner("subrayado", .02 + azar() * .6, que < .2 ? textos[i % 4] : "", que < .12 ? "suelta" : que > .5 ? MANOS[i % 3] : "");
			}
			poner("subrayado", .6, "", "suelta");
			poner("nota_margen", .26, "", "suelta");
			poner("nota_margen", .44, "Compararlo con Aquiles.");
			poner("marcador", .35, "", "suelta");
			poner("marcador", .5);
		}
		const enCap = (i, texto, aMano) => {
			const id = poner("nota_capitulo", capitulos[i].fraccion, texto);
			if (aMano) tinta.add(id);
		};
		enCap(1, "", true);
		enCap(4, "El discurso de la edad de oro.", true);
		enCap(6, "Los molinos.", false);
		if (caso === "largo") {
			enCap(5, "", true);
			enCap(7, "", true);
			enCap(8, "", true);
		}
		const suelto = (dia, contenido, aMano) => {
			const id = "g" + dia;
			if (aMano) tinta.add(id);
			notas.push({
				...notas[0],
				id,
				tipo: "nota_libro",
				ancla: void 0,
				contenido,
				enlaces: [],
				creadoEn: `2026-12-${dia}T10:00:00Z`
			});
		};
		suelto("28", "", true);
		suelto("29", "Se ríe de su héroe, pero lo quiere.", false);
		suelto("30", "Empezado en Medellín.", true);
		return {
			mapa: construirMapa(notas, capitulos, "q", (x) => tinta.has(x.id)),
			notas: new Map(notas.map((x) => [x.id, x])),
			tinta
		};
	}
	function hoja() {
		const c = document.createElement("canvas");
		c.width = 600;
		c.height = 800;
		const g = c.getContext("2d");
		g.fillStyle = "#fff";
		g.fillRect(0, 0, 600, 800);
		g.strokeStyle = "#1c2a4a";
		g.lineWidth = 3;
		g.lineCap = "round";
		for (let r = 0; r < 5; r++) {
			g.beginPath();
			for (let x = 50; x < 480 - r * 40; x += 3) g.lineTo(x, 80 + r * 46 + Math.sin(x / 5 + r) * 9 * Math.sin(x / 37));
			g.stroke();
		}
		return new Promise((r) => c.toBlob((b) => r(b)));
	}
	const q = new URLSearchParams(location.search);
	let tinta = /* @__PURE__ */ new Set();
	const lector = {
		fraccionActual: .62,
		caracteresDelLibro: async () => 1e6,
		paginasDeCapitulo: async () => {
			await new Promise((r) => setTimeout(r, 250));
			return {
				total: 12,
				paginas: /* @__PURE__ */ new Map()
			};
		}
	};
	const nada = (que) => (dato) => {
		document.title = que + (dato === void 0 ? "" : " " + dato);
	};
	const espina = new Espina(lector, nada("tocó"), nada("cuaderno"), nada("capítulo"), {
		conTinta: (n) => tinta.has(n.id),
		paginas: (n) => [{
			paginaId: n.id,
			marca: "1",
			escrita: true,
			estado: "lista"
		}],
		imagen: hoja
	});
	function abrir(caso) {
		const d = libro(caso);
		tinta = d.tinta;
		lector.fraccionActual = caso === "largo" ? .25 : .62;
		espina.abrir("Don Quijote de la Mancha", d.mapa, d.notas);
	}
	ponerTema({
		tema: "manila",
		modo: q.get("modo") === "oscuro" ? "oscuro" : "claro"
	});
	document.querySelectorAll("[data-mano-demo]").forEach((el) => {
		el.innerHTML = simbolo(el.dataset.manoDemo);
	});
	document.querySelectorAll("[data-caso]").forEach((b) => {
		b.onclick = () => abrir(b.dataset.caso);
	});
	document.querySelector("#cambiar-modo").onclick = () => ponerTema({
		tema: "manila",
		modo: document.documentElement.dataset.modo === "oscuro" ? "claro" : "oscuro"
	});
	if (q.get("caso")) abrir(q.get("caso"));

})();