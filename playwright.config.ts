import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against a fresh SYNTHETIC DEMO database. The API runs on :4100 and the web dev server on :5180, so a running
 * local instance on :4000/:5173 is not disturbed.
 * Browser: Playwright's Chromium (`npx playwright install chromium`), or set AQUA_GRID_E2E_BROWSER to the path
 * of an installed Chrome/Edge executable.
 */
const executablePath = process.env.AQUA_GRID_E2E_BROWSER;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [['list']],
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://localhost:5180',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    launchOptions: executablePath ? { executablePath, args: ['--no-sandbox'] } : {},
  },
  webServer: [
    {
      command: 'npx tsx apps/api/src/cli.ts reset && npx tsx apps/api/src/server.ts',
      url: 'http://localhost:4100/api/health',
      env: { AQUA_GRID_API_PORT: '4100', AQUA_GRID_DB_PATH: './data/e2e.db', AQUA_GRID_LOG_LEVEL: 'silent' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npm run dev --workspace @aqua-grid/web -- --port 5180',
      url: 'http://localhost:5180',
      env: { AQUA_GRID_API_URL: 'http://localhost:4100' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
