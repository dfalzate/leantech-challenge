/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API base URL. Defaults to `/api`, which the Vite dev server proxies to the backend. */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
