import { defineConfig } from 'vite';
import { UI_BUILD, uiPlugins } from '../../config/vite.ui';

export default defineConfig({
  plugins: uiPlugins(),
  // Forge serves resources from a CDN path unknown at build time, so asset URLs must be relative.
  base: './',
  build: UI_BUILD,
  server: { port: 3000, strictPort: true },
});
