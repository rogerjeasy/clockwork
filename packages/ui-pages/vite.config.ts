import { defineConfig } from 'vite';
import { uiPlugins } from '../../config/vite.ui';

export default defineConfig({
  plugins: uiPlugins(),
  // Forge serves resources from a CDN path unknown at build time, so asset URLs must be relative.
  base: './',
  // The bundle budget is enforced by scripts/check-bundle-size.mjs instead of Vite's warning.
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 1024 },
  server: { port: 3001, strictPort: true },
});
