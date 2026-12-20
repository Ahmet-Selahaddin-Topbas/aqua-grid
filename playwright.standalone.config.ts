import { defineConfig, devices } from '@playwright/test';

/**
 * The same E2E suite against the standalone single-file panel, served under a strict content security policy and a
 * sandbox without same-origin (no storage), the worst case of an artifact host. Build it first:
 * `npm run build:standalone`.
 */
const executablePath = process.env.AQUA_GRID_E2E_BROWSER;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  reporter: [['list']],
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://localhost:5190',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    launchOptions: executablePath ? { executablePath, args: ['--no-sandbox'] } : {},
  },
  webServer: { command: 'node scripts/serve-standalone.mjs', url: 'http://localhost:5190', reuseExistingServer: false, timeout: 30_000 },
});
