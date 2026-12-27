import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { local } from './src/edition.js';

/** The Mac app says ⌘ and “this Mac” (ADR 172): `vite build --mode mac` rewrites those words in the pages, so they are written once. */
const macWords = { name: 'inkwright-mac-words', enforce: /** @type {'pre'} */ ('pre'),
  transform: (code, id) => (/\/src\/.*\.jsx?$/.test(id) && !id.endsWith('/src/edition.js') ? { code: local(code, true), map: null } : null) };

export default defineConfig(({ mode }) => ({
  plugins: [...(mode === 'mac' ? [macWords] : []), react()],
  base: './',
  server: { port: 5199, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
}));
