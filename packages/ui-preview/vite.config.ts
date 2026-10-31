import { defineConfig } from 'vite';
import { UI_BUILD, uiPlugins } from '../../config/vite.ui';

export default defineConfig({
  plugins: uiPlugins(),
  base: './',
  server: { port: 4173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // The surfaces' own CSS settings, so the preview orders styles as Forge serves them.
  build: { ...UI_BUILD, chunkSizeWarningLimit: 2048 },
});
