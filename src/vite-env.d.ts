/// <reference types="vite/client" />

// Somente variáveis públicas (VITE_*) chegam ao navegador. Segredos ficam no servidor.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_TOMTOM_MAP_KEY?: string;
  /** "true" somente depois de configurar o provedor Google no Supabase Auth. */
  readonly VITE_AUTH_GOOGLE_ENABLED?: string;
  /** "true" liga a busca de demonstração (empresas fictícias), apenas em `vite dev`. */
  readonly VITE_SEARCH_DEMO?: string;
}
