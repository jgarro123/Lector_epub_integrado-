import { describe, expect, it } from "vitest";
import { buscarPasaje, prepararSeccion } from "./core/pasaje";
import { rangoDe, signosDe, textoDe } from "./texto-libro";

function documento(html: string) {
  // En el navegador simulado los rangos solo funcionan con el documento principal.
  document.body.innerHTML = html;
  return document;
}

/** De lo leído en la foto a lo que quedaría subrayado. */
function subrayado(html: string, leido: string) {
  const doc = documento(html), texto = textoDe(doc);
  const [hallazgo] = buscarPasaje([prepararSeccion(texto.trozos)], leido);
  const rango = rangoDe(doc, texto, hallazgo.desde, hallazgo.hasta, signosDe(leido))!;
  // El navegador simulado no sabe dar el texto de un rango: se arma con sus dos bordes.
  const todo = texto.nodos.map(n => n.data);
  const [a, b] = [rango.startContainer, rango.endContainer].map(n => texto.nodos.indexOf(n as Text));
  todo[b] = todo[b].slice(0, rango.endOffset);
  todo[a] = todo[a].slice(rango.startOffset);
  return todo.slice(a, b + 1).join("|");
}

describe("del texto leído al rango del EPUB", () => {
  it("las cursivas no parten una palabra y los párrafos sí las separan", () => {
    const html = "<p>Ella nunca quiso <em>des</em>pedirse</p><p>Marcos cerró la puerta del jardín.</p>";
    expect(subrayado(html, "quiso despedirse Marcos cerró la puerta")).toBe("quiso |des|pedirse|Marcos cerró la puerta");
    expect(subrayado(html, "Marcos cerró la puerta del")).toBe("Marcos cerró la puerta del");
  });

  it("los signos de los extremos se incluyen solo si estaban en lo leído", () => {
    const html = "<p>Entonces dijo: «¿Quién apagó la lámpara del puerto?», y nadie respondió.</p>";
    expect(subrayado(html, "«¿Quién apagó la lámpara del puerto?»")).toBe("«¿Quién apagó la lámpara del puerto?»");
    expect(subrayado(html, "Quién apagó la lámpara del puerto")).toBe("Quién apagó la lámpara del puerto");
  });

  it("no busca en el código que traiga el EPUB", () => {
    const html = "<style>.a { color: red }</style><script>var molino = 'viejo'</script><p>El molino viejo.</p>";
    expect(textoDe(documento(html)).trozos.map(t => t.texto)).toEqual(["El molino viejo."]);
  });
});
