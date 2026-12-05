import { defineConfig } from 'vitest/config';
import { TEST_TIMEOUT_MS } from './config/vite.ui';

// One test run for the whole repository. UI packages bring their own config
// (they need the Compiled and React plugins); backend and shared run in Node.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'backend',
          include: ['src/**/*.test.ts'],
          environment: 'node',
          testTimeout: TEST_TIMEOUT_MS,
        },
      },
      {
        test: {
          name: 'shared',
          include: ['packages/shared/src/**/*.test.ts'],
          environment: 'node',
          testTimeout: TEST_TIMEOUT_MS,
        },
      },
      // Tests of the tooling itself, e.g. that the lint bans fire.
      {
        test: {
          name: 'tooling',
          include: ['config/**/*.test.ts'],
          environment: 'node',
          testTimeout: TEST_TIMEOUT_MS,
        },
      },
      'packages/ui-shared/vitest.config.ts',
      'packages/ui-panel/vitest.config.ts',
      'packages/ui-pages/vitest.config.ts',
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**', 'packages/*/src/**'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/index.ts',
        'packages/ui-preview/**',
        '**/main.tsx',
        '**/testing/**',
        'src/handlers/**',
        // Wiring only, like the handlers: it builds adapters and services and decides nothing.
        'src/composition/**',
      ],
      reporter: ['text-summary', 'html'],
      thresholds: {
        'src/platform/**': { lines: 95, branches: 95, functions: 95, statements: 95 },
        'src/services/**': { lines: 95, branches: 95, functions: 95, statements: 95 },
        'src/adapters/**': { lines: 95, branches: 95, functions: 95, statements: 95 },
        'src/domain/**': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'packages/shared/src/**': { lines: 95, branches: 95, functions: 95, statements: 95 },
        'packages/ui-*/src/**': { lines: 80, branches: 80, functions: 80, statements: 80 },
      },
    },
  },
});
