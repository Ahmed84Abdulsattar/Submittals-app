import { defineConfig, devices } from '@playwright/test';

/**
 * Production smoke (D58): runs e2e/smoke/ only, against an already deployed instance (no web server is started, no mock
 * API, no fixed clock). Target and smoke user (a VIEWER of one project) come from SMOKE_BASE_URL / SMOKE_USER_EMAIL / SMOKE_USER_PASSWORD; without
 * them every test is skipped. Usage: `pnpm exec playwright test -c e2e/smoke/playwright.smoke.config.ts`.
 */
const baseURL = process.env.SMOKE_BASE_URL?.trim().replace(/\/+$/, '') || undefined;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: '.',
  testMatch: /production-smoke\.spec\.ts$/,
  outputDir: '../../test-results/smoke',
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  // One retry absorbs a cold start of a scaled-to-zero container; a real failure still fails.
  retries: 1,
  timeout: 60_000,
  reporter: isCI ? [['github'], ['html', { open: 'never', outputFolder: '../../playwright-report/smoke' }]] : [['list']],
  use: {
    baseURL,
    // A trace would record the smoke user's password (the fill step) and production data: never kept.
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    ignoreHTTPSErrors: false,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
