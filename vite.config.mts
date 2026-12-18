import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

const root = path.resolve(import.meta.dirname, 'src/frontend');

export default defineConfig({
  root,
  plugins: [react()],
  base: '/public/',
  publicDir: false,
  build: {
    outDir: path.resolve(import.meta.dirname, 'build/public'),
    emptyOutDir: false,
    manifest: true,
    sourcemap: true,
    target: 'es2022',
    rollupOptions: {
      input: [path.join(root, 'app/app.ts'), path.join(root, 'app/app.css')],
    },
  },
});
