// «Buscar en Chrome» vive en Android y aquí no se puede ejecutar. Se comprueba lo que, si se perdiera al
// regenerar el proyecto, lo haría desaparecer de la barra de selección sin ningún error.
import { describe, expect, it } from "vitest";
import codigo from "../src-tauri/gen/android/app/src/main/java/io/github/jgarro123/milector/BuscarActivity.kt?raw";
import xml from "../src-tauri/gen/android/app/src/main/AndroidManifest.xml?raw";
import textos from "../src-tauri/gen/android/app/src/main/res/values/strings.xml?raw";

describe("«Buscar en Chrome» en la barra de selección de Android", () => {
  const manifiesto = new DOMParser().parseFromString(xml, "application/xml");
  const actividad = [...manifiesto.querySelectorAll("activity")].find(a => a.getAttribute("android:name") === ".BuscarActivity")!;

  it("se ofrece para cualquier texto seleccionado, con su nombre", () => {
    expect(actividad.getAttribute("android:exported")).toBe("true"); // si no, Android no la enseña
    expect(actividad.querySelector("action")!.getAttribute("android:name")).toBe("android.intent.action.PROCESS_TEXT");
    expect(actividad.querySelector("data")!.getAttribute("android:mimeType")).toBe("text/plain");
    expect(actividad.getAttribute("android:label")).toBe("@string/buscar_en_chrome");
    expect(textos).toContain('<string name="buscar_en_chrome">"Buscar en Chrome"</string>');
  });

  it("abre Chrome en una pestaña nueva", () => {
    expect(codigo).toContain('"com.android.chrome"');
    expect(codigo).toContain("Browser.EXTRA_CREATE_NEW_TAB, true");
  });
});
