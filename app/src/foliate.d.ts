// foliate-js es JavaScript sin tipos: le decimos a TypeScript que el módulo existe.
declare module "foliate-js/view.js";

// El dibujante de marcas (subrayados) de foliate-js.
declare module "foliate-js/overlayer.js";

declare module "foliate-js/epubcfi.js" {
  export function collapse(cfi: string, alFinal?: boolean): string;
  export function compare(a: string, b: string): number;
}
