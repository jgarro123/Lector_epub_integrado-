import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { retornoVentana } from "./retorno-oauth";

const ventana = { closed: false };
beforeEach(() => {
  vi.useFakeTimers();
  ventana.closed = false;
  vi.spyOn(window, "open").mockReturnValue(ventana as Window);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const responder = () => window.dispatchEvent(new MessageEvent("message", {
  origin: location.origin, data: { tipo: "milector-oauth-retorno", url: "http://localhost/?code=a&state=b" },
}));

it("la respuesta vale aunque llegue justo después de cerrarse la ventana", async () => {
  const espera = retornoVentana(uri => uri);
  ventana.closed = true;
  await vi.advanceTimersByTimeAsync(1200);
  responder();
  await expect(espera).resolves.toMatchObject({ urlRetorno: "http://localhost/?code=a&state=b" });
});

it("si la persona cierra la ventana sin terminar, deja de esperar", async () => {
  const espera = retornoVentana(uri => uri);
  const fallo = expect(espera).rejects.toThrow("Se cerró la ventana");
  ventana.closed = true;
  await vi.advanceTimersByTimeAsync(1600);
  await fallo;
});
