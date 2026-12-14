/// <reference types="vite/client" />

// Variables que Vite lee de app/.env.local (archivo que NO se sube al repositorio).
interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_GOOGLE_CLIENT_SECRET?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
