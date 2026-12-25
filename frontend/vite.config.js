import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const here = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root: here,
  plugins: [react()],
  base: './',
  cacheDir: path.join(here, '.vite-cache'),
  server: { port: 5173, strictPort: false },
  build: { outDir: path.join(here, 'dist'), emptyOutDir: true }
});



