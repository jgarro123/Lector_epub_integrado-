import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MedidaHistoria, percentil } from "./medida-historia";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); });

it("el percentil no inventa: devuelve un valor medido, y cero sin medidas", () => {
  expect(percentil([], 0.5)).toBe(0);
  expect(percentil([30, 10, 20], 0.5)).toBe(20);
  expect(percentil([30, 10, 20], 0.95)).toBe(30);
});

it("solo se ve con cinco toques seguidos en el título, y se quita sola", () => {
  const medida = new MedidaHistoria(), titulo = document.createElement("i");
  titulo.textContent = "Tu historia lectora";
  const tocar = (veces: number, cada: number) => {
    for (let i = 0; i < veces; i++) {
      medida.alTocarTitulo(titulo);
      vi.advanceTimersByTime(cada);
    }
  };
  tocar(8, 900); // despacio, nunca
  tocar(4, 100);
  expect(titulo.textContent).toBe("Tu historia lectora");
  vi.advanceTimersByTime(1000);
  tocar(5, 100);
  expect(titulo.textContent).toContain("dibujar");
  vi.advanceTimersByTime(12_000);
  expect(titulo.textContent).toBe("Tu historia lectora");
});

it("se guarda en este dispositivo y separa los gestos de las pausas", () => {
  const medida = new MedidaHistoria();
  medida.empezar();
  for (let i = 0; i < 10; i++) {
    vi.advanceTimersByTime(i === 5 ? 3000 : 16);
    medida.paso(4);
  }
  medida.guardar();
  expect(JSON.parse(localStorage.getItem("mi-lector.medida-historia")!)).toMatchObject({ pasos: 10, dibujoMs: [4, 4], entreDibujosMs: [16, 16] });
});
