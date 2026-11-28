import { defineConfig, devices } from '@playwright/test';

/**
 * UI tests run against the Vite dev server in a real Chromium-family browser.
 * Locally this uses the installed Microsoft Edge / Chrome (no browser download
 * needed); CI installs Playwright's Chromium.
 */
const channel = process.env.PW_CHANNEL ?? (process.env.CI ? undefined : 'msedge');

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:1420',
    viewport: { width: 1100, height: 700 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1100, height: 700 }, channel } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:1420',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
