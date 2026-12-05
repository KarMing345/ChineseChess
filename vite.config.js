import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // dist/ works from any sub-folder
  worker: { format: 'es' }, // the AI runs in a module Web Worker
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
