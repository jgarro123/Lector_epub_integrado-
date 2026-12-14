import { describe, expect, it } from "vitest";
import { markdownAHtml } from "./markdown";

describe("markdownAHtml", () => {
  it("párrafos, negrita y cursiva", () => {
    expect(markdownAHtml("Una **idea** y algo *sutil*.\n\nOtro párrafo")).toBe(
      "<p>Una <strong>idea</strong> y algo <em>sutil</em>.</p><p>Otro párrafo</p>",
    );
  });

  it("listas con guion", () => {
    expect(markdownAHtml("- uno\n- dos")).toBe("<ul><li>uno</li><li>dos</li></ul>");
  });

  it("un salto simple es un salto de línea", () => {
    expect(markdownAHtml("línea 1\nlínea 2")).toBe("<p>línea 1<br>línea 2</p>");
  });

  it("nunca deja pasar HTML: lo escapa", () => {
    expect(markdownAHtml('<img src=x onerror="alert(1)">')).toBe(
      "<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>",
    );
  });
});
