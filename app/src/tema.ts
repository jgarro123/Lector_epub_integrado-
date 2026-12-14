// Motor de temas de MI lector (ver docs/diseno.md, «La plantilla de color»).
//
// Idea: un tema es una paleta de solo CUATRO colores por modo (papel, tinta, acento y apoyo).
// Todo lo demás (superficies, bordes, texto tenue, renglones, el trazo de Claude…) se deriva
// de ellos con mezclas y con comprobaciones de contraste. Así cualquier paleta queda coherente
// y legible en toda la app, en claro y en oscuro.
import { asegurarContraste, contraste, leerHex, mezclar } from "./tema-color";

/** Los cuatro colores de entrada de un modo. */
export interface Paleta {
  papel: string; // fondo: la cartulina
  tinta: string; // texto principal
  acento: string; // lo que importa: la acción principal, los sellos, la línea roja de la ficha
  apoyo: string; // información secundaria con color: la signatura, los renglones
}

export type Modo = "claro" | "oscuro";
export type PreferenciaModo = Modo | "sistema";

export interface Tema {
  id: string;
  nombre: string;
  claro: Paleta;
  oscuro: Paleta;
}

/** Contrastes mínimos que el motor garantiza (WCAG). */
export const MINIMOS = {
  texto: 7, // leer mucho rato: nivel AAA
  textoSecundario: 4.5, // tenue, acento y apoyo cuando se usan como texto: nivel AA
  trazo: 3, // bordes y marcas gráficas, como el punteado de Claude
};

/** Temas incluidos. El primero es el predeterminado. */
export const TEMAS: Tema[] = [
  {
    id: "manila",
    nombre: "Manila",
    claro: { papel: "#ebe2cc", tinta: "#262422", acento: "#b3392a", apoyo: "#2f5f8f" },
    oscuro: { papel: "#1e1d1a", tinta: "#e8dfcb", acento: "#e67c64", apoyo: "#86aee0" },
  },
  {
    id: "archivo-verde",
    nombre: "Archivo verde",
    claro: { papel: "#e3e6d8", tinta: "#20251f", acento: "#2f6b4f", apoyo: "#8a5a2b" },
    oscuro: { papel: "#191c19", tinta: "#e2e6d8", acento: "#7cc39b", apoyo: "#d9a36b" },
  },
  {
    id: "papel-copia",
    nombre: "Papel copia",
    claro: { papel: "#e9ecf2", tinta: "#1c2230", acento: "#3346a8", apoyo: "#b4532a" },
    oscuro: { papel: "#171a22", tinta: "#e3e6ef", acento: "#9aa9f2", apoyo: "#e49a73" },
  },
];

/** Las variables CSS que produce un tema (sin el «--» delante). */
export type Tokens = Record<string, string>;

/**
 * Deriva todas las variables del tema a partir de una paleta.
 * Los nombres de antes (--fondo, --texto, --tenue, --borde, --acento, --aviso) se conservan
 * como alias, porque otras pantallas ya los usan.
 */
export function derivarTokens(paleta: Paleta, modo: Modo): Tokens {
  for (const c of Object.values(paleta)) leerHex(c); // falla pronto si algún color no es válido

  const papel = paleta.papel;
  const tinta = asegurarContraste(paleta.tinta, [papel], MINIMOS.texto);
  // Superficies: el papel teñido de tinta. En claro quedan un poco más oscuras; en oscuro, más claras.
  const superficie = mezclar(papel, tinta, 0.06); // fichas y tarjetas
  const hundido = mezclar(papel, tinta, 0.13); // pestañas, carriles de progreso
  const borde = mezclar(papel, tinta, 0.2);
  const fondos = [papel, superficie, hundido]; // donde puede ir texto
  const tenue = asegurarContraste(mezclar(tinta, papel, 0.38), fondos, MINIMOS.textoSecundario);
  // El acento y el apoyo solo van como texto sobre el papel o sobre una ficha (nunca sobre lo
  // hundido): exigirles más los oscurecería sin necesidad y la paleta perdería su carácter.
  const fondosColor = [papel, superficie];
  const acento = asegurarContraste(paleta.acento, fondosColor, MINIMOS.textoSecundario);
  const apoyo = asegurarContraste(paleta.apoyo, fondosColor, MINIMOS.textoSecundario);
  // Texto sobre el acento (el botón principal): el que más contraste dé entre papel y tinta.
  const sobreAcento = contraste(papel, acento) >= contraste(tinta, acento) ? papel : tinta;
  const acentoSuave = mezclar(papel, acento, 0.15);
  // Renglones de la ficha: el apoyo muy diluido en la cartulina.
  const renglon = mezclar(superficie, apoyo, modo === "claro" ? 0.28 : 0.22);
  // Lo de Claude es siempre neutro: un gris sacado de la tinta, nunca un color de la paleta.
  const claude = asegurarContraste(mezclar(tinta, papel, 0.45), fondos, MINIMOS.trazo);
  // Mesa: lo que hay detrás de los paneles (el velo de un diálogo, por ejemplo).
  const mesa = modo === "claro" ? mezclar(papel, tinta, 0.2) : mezclar(papel, "#000000", 0.3);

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
    renglon,
    claude,
    mesa,
    // Fuerza de los subrayados del usuario: de noche, menos opacos para no deslumbrar.
    "fuerza-marca": modo === "claro" ? "50%" : "38%",
    // Alias de los nombres anteriores al motor de temas.
    fondo: papel,
    texto: tinta,
    aviso: acentoSuave,
  };
}

/** Decide el modo efectivo: el elegido o, con «sistema», el del dispositivo. */
export function resolverModo(preferencia: PreferenciaModo, sistemaOscuro: boolean): Modo {
  if (preferencia === "sistema") return sistemaOscuro ? "oscuro" : "claro";
  return preferencia;
}

/** Busca un tema por su id; si no existe, devuelve el predeterminado. */
export function buscarTema(id: string | undefined): Tema {
  return TEMAS.find((t) => t.id === id) ?? TEMAS[0];
}

/** Escribe los tokens como variables CSS en un elemento (normalmente <html>). */
export function aplicarTokens(raiz: HTMLElement, tokens: Tokens, modo: Modo): void {
  for (const [nombre, valor] of Object.entries(tokens)) raiz.style.setProperty(`--${nombre}`, valor);
  raiz.dataset.modo = modo;
  raiz.style.colorScheme = modo === "claro" ? "light" : "dark";
  // En Android, la barra de estado toma este color: así la app se ve de una sola pieza.
  const meta = raiz.ownerDocument.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  meta?.setAttribute("content", tokens.papel);
}

// ---------------------------------------------------------------------------------------------
// Estado del tema en la app: qué tema y modo están puestos y quién quiere enterarse si cambian.

export interface TemaAplicado {
  tema: Tema;
  modo: Modo;
  tokens: Tokens;
}

export interface Preferencia {
  tema: string;
  modo: PreferenciaModo;
}

const CLAVE = "mi-lector.tema"; // preferencia guardada en este dispositivo (no se sincroniza)
const oyentes = new Set<(t: TemaAplicado) => void>();
let actual: TemaAplicado | null = null;

/** Lee la preferencia guardada; si no hay o está dañada, Manila siguiendo al sistema. */
export function leerPreferencia(almacen: Pick<Storage, "getItem"> = localStorage): Preferencia {
  try {
    const p = JSON.parse(almacen.getItem(CLAVE) ?? "null") as Partial<Preferencia> | null;
    const modo = p?.modo === "claro" || p?.modo === "oscuro" ? p.modo : "sistema";
    return { tema: buscarTema(p?.tema).id, modo };
  } catch {
    return { tema: TEMAS[0].id, modo: "sistema" };
  }
}

/** Pone el tema según la preferencia y avisa a los oyentes. Devuelve lo aplicado. */
export function ponerTema(
  preferencia: Preferencia,
  sistemaOscuro = matchMedia("(prefers-color-scheme: dark)").matches,
  raiz: HTMLElement = document.documentElement,
): TemaAplicado {
  const tema = buscarTema(preferencia.tema);
  const modo = resolverModo(preferencia.modo, sistemaOscuro);
  const tokens = derivarTokens(tema[modo], modo);
  aplicarTokens(raiz, tokens, modo);
  actual = { tema, modo, tokens };
  oyentes.forEach((f) => f(actual!));
  return actual;
}

/** Guarda una preferencia nueva y la aplica. */
export function elegirTema(preferencia: Preferencia, almacen: Pick<Storage, "setItem"> = localStorage): TemaAplicado {
  almacen.setItem(CLAVE, JSON.stringify(preferencia));
  return ponerTema(preferencia);
}

/** Avisa cada vez que cambia el tema (por ejemplo, para volver a teñir el libro). Devuelve cómo dejar de escuchar. */
export function escucharTema(f: (t: TemaAplicado) => void): () => void {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

export function temaActual(): TemaAplicado | null {
  return actual;
}

/**
 * Arranca el tema al abrir la app y lo mantiene al día si el dispositivo cambia
 * entre claro y oscuro (por ejemplo, el modo noche automático de la tablet).
 */
export function iniciarTema(): TemaAplicado {
  const consulta = matchMedia("(prefers-color-scheme: dark)");
  consulta.addEventListener("change", (e) => ponerTema(leerPreferencia(), e.matches));
  return ponerTema(leerPreferencia(), consulta.matches);
}
