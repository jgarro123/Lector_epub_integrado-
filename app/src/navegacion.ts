import { hayHojaAbierta } from "./hojas";

const $ = (id: string) => document.getElementById(id)!;

export function montarBarras() {
  const cuerpo = document.body;
  const menu = $("menu-notas");
  const seleccion = $("barra-seleccion");
  let temporizador: ReturnType<typeof setTimeout> | undefined;

  function ocultar() {
    clearTimeout(temporizador);
    cuerpo.classList.remove("barras-visibles");
  }
  function enUso() {
    return !menu.hidden || !seleccion.hidden || hayHojaAbierta();
  }
  function esperar() {
    clearTimeout(temporizador);
    if (cuerpo.classList.contains("barras-visibles") && !enUso()) {
      temporizador = setTimeout(ocultar, 5000);
    }
  }
  function mostrar() {
    cuerpo.classList.add("barras-visibles");
    esperar();
  }
  // Al cerrar la última herramienta se vuelve a disponer de cinco segundos completos.
  const cambios = new MutationObserver(esperar);
  for (const el of [menu, seleccion, ...Array.from(document.querySelectorAll(".hoja"))]) {
    cambios.observe(el, { attributes: true, attributeFilter: ["hidden"] });
  }
  for (const el of [$("barra"), $("pie")]) {
    el.addEventListener("pointerdown", esperar);
    el.addEventListener("keydown", esperar);
  }
  return {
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

export function montarPestanas() {
  const clave = "mi-lector.pestana";
  const botones = Array.from($("pestanas").querySelectorAll("button"));

  function elegir(activo: HTMLButtonElement) {
    for (const boton of botones) {
      boton.setAttribute("aria-selected", String(boton === activo));
      boton.tabIndex = boton === activo ? 0 : -1;
      $(boton.getAttribute("aria-controls")!).hidden = boton !== activo;
    }
    localStorage.setItem(clave, activo.id);
  }
  const anterior = localStorage.getItem(clave);
  elegir(botones.find(b => b.id === anterior) ?? botones[0]);
  botones.forEach((boton, i) => {
    boton.onclick = () => elegir(boton);
    boton.onkeydown = ev => {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      ev.preventDefault();
      const paso = ev.key === "ArrowRight" ? 1 : -1;
      const destino = botones[(i + paso + botones.length) % botones.length];
      elegir(destino);
      destino.focus();
    };
  });
}
