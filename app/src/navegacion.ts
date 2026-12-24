import { hayHojaAbierta } from "./hojas";

const $ = (id: string) => document.getElementById(id)!;

// Las barras no se esconden solas: solo con un toque en el centro o al pasar la página.
// Con un reloj, un toque tardío para «Aa» caía en la esquina y marcaba la página.
export function montarBarras() {
  const cuerpo = document.body;
  const seleccion = $("barra-seleccion");

  function ocultar() {
    cuerpo.classList.remove("barras-visibles");
  }
  function enUso() {
    return !seleccion.hidden || hayHojaAbierta();
  }
  function mostrar() {
    cuerpo.classList.add("barras-visibles");
  }
  return {
    mostrar,
    ocultar,
    alPasarPagina() {
      if (!enUso()) ocultar();
    },
    alternar() {
      if (cuerpo.classList.contains("barras-visibles")) ocultar();
      else mostrar();
    },
    notas() {
      mostrar();
      $("btn-notas").click();
    },
  };
}

/** `alEntrar` avisa cuando la persona cambia de pestaña, no al restaurar la última. */
export function montarPestanas(alEntrar: (id: string) => void) {
  const clave = "mi-lector.pestana";
  // Una pestaña escondida tampoco se elige, aunque fuera la última que se usó.
  const botones = Array.from($("pestanas").querySelectorAll("button")).filter(b => !b.hidden);
  // La historia se abre encima, a pantalla completa: no cambia la pestaña en la que se estaba.
  const abreEncima = (b: HTMLButtonElement) => b.hasAttribute("aria-haspopup");
  const pestanas = botones.filter(b => !abreEncima(b));

  function elegir(activo: HTMLButtonElement) {
    for (const boton of pestanas) {
      boton.setAttribute("aria-selected", String(boton === activo));
      boton.tabIndex = boton === activo ? 0 : -1;
      $(boton.getAttribute("aria-controls")!).hidden = boton !== activo;
    }
    localStorage.setItem(clave, activo.id);
  }
  const anterior = localStorage.getItem(clave);
  elegir(pestanas.find(b => b.id === anterior) ?? pestanas[0]);
  botones.forEach((boton, i) => {
    boton.onclick = () => {
      if (abreEncima(boton)) return alEntrar(boton.id);
      const cambia = boton.getAttribute("aria-selected") !== "true";
      elegir(boton);
      if (cambia) alEntrar(boton.id);
    };
    boton.onkeydown = ev => {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      ev.preventDefault();
      const paso = ev.key === "ArrowRight" ? 1 : -1;
      const destino = botones[(i + paso + botones.length) % botones.length];
      // Con las flechas solo se llega a ella: se abre con Intro.
      if (!abreEncima(destino)) destino.click();
      destino.focus();
    };
  });
  return (id: string) => elegir(pestanas.find(b => b.id === id)!);
}
