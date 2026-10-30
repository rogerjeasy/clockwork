import { defineConfig } from 'vite';
import { uiPlugins } from '../../config/vite.ui';

export default defineConfig({
  plugins: uiPlugins(),
  base: './',
  server: { port: 4173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2048 },
});
