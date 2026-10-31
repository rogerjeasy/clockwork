import compiled from '@compiled/vite-plugin';
import react from '@vitejs/plugin-react';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { PluginOption } from 'vite';
import { defineProject } from 'vitest/config';
import { noFeatureGates } from './featureGates';

const require = createRequire(import.meta.url);

/**
 * Plugins every Clockwork UI package builds and tests with. Compiled must run
 * before React so `cssMap` calls are compiled away before JSX is transformed;
 * the tokens plugin first turns `token('space.300')` into a static CSS variable
 * Compiled can extract. Babel plugins are passed as resolved paths because
 * Compiled resolves bare names from a virtual base outside node_modules.
 * Atlaskit's feature-gate client is replaced by a stub that answers every gate
 * off, as the client itself does when nothing initialises it (./featureGates).
 */
export function uiPlugins(): PluginOption[] {
  const compiledPlugin: PluginOption = compiled({
    importReact: false,
    importSources: ['@atlaskit/css'],
    transformerBabelPlugins: [require.resolve('@atlaskit/tokens/babel-plugin')],
  }) as PluginOption;
  return [noFeatureGates(), compiledPlugin, react()];
}

const setupFile = fileURLToPath(new URL('./vitest.ui-setup.ts', import.meta.url));

/**
 * Per-test limit for every project. The pre-commit hook runs the whole suite
 * while other work shares the machine; under load, tests that take under two
 * seconds alone ran past Vitest's default 5 s and failed commits.
 */
export const TEST_TIMEOUT_MS = 15_000;

/** Vitest project for a UI package: jsdom, Testing Library matchers, the UI plugins. */
export function uiTestProject(name: string) {
  return defineProject({
    plugins: uiPlugins(),
    test: {
      name,
      environment: 'jsdom',
      testTimeout: TEST_TIMEOUT_MS,
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: [setupFile],
    },
  });
}
