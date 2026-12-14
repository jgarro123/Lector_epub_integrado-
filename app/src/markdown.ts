// Formato sencillo para las notas: párrafos, **negrita**, *cursiva* y listas con «- ».
// Convierte el texto en HTML seguro: primero se escapa todo lo que podría ser código,
// así una nota nunca puede inyectar nada en la página.

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function enLinea(texto: string): string {
  return escapar(texto)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|\W)_(?!\s)(.+?)_(?=\W|$)/g, "$1<em>$2</em>");
}

export function markdownAHtml(contenido: string): string {
  const bloques = contenido.trim().split(/\n\s*\n/).filter(Boolean);
  return bloques
    .map((bloque) => {
      const lineas = bloque.split("\n");
      if (lineas.every((l) => /^\s*[-*]\s+/.test(l))) {
        const items = lineas.map((l) => `<li>${enLinea(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("");
        return `<ul>${items}</ul>`;
      }
      return `<p>${lineas.map(enLinea).join("<br>")}</p>`;
    })
    .join("");
}
