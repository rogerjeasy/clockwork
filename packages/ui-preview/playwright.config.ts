import { defineConfig, devices } from '@playwright/test';

// Runs against the built preview, the closest local stand-in for Forge's static hosting.
// E2E_PORT gives each checkout on a shared machine its own server, so a run
// never reuses a preview another worktree built.
const port = Number(process.env['E2E_PORT'] ?? '4173');
const url = `http://localhost:${String(port)}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI']
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite build && npx vite preview --port ${String(port)} --strictPort`,
    url,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
