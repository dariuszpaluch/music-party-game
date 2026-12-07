import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

const root = path.resolve(import.meta.dirname, 'src/frontend');

// Backend integration: Express renders the page, Vite builds (and in dev serves) only the browser code.
// https://vite.dev/guide/backend-integration
export default defineConfig({
  root,
  plugins: [react()],
  base: '/public/',
  // Icons come from src/public (copied by build-app.cjs)
  publicDir: false,
  build: {
    outDir: path.resolve(import.meta.dirname, 'build/public'),
    // build-app.cjs has already cleaned build/ and written the static files there
    emptyOutDir: false,
    // .vite/manifest.json maps the entries to the hashed files (src/server/web/pageAssets.ts)
    manifest: true,
    sourcemap: true,
    target: 'es2022',
    rollupOptions: {
      input: [path.join(root, 'app/app.ts'), path.join(root, 'app/app.css')],
    },
  },
});
