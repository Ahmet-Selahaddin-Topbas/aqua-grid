/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** '1' in the standalone build (API in the page, sql.js storage, in-memory routing). */
  readonly VITE_STANDALONE?: string;
}
