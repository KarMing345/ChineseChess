import { defineConfig } from 'vite';
import { lanPlugin } from './server/lan.js';

export default defineConfig({
  plugins: [lanPlugin()],
  base: './', // dist/ works from any sub-folder
  worker: { format: 'es' }, // the AI runs in a module Web Worker
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
