import { defineConfig, devices, type Project } from '@playwright/test';

/**
 * Browser checks on the real app (`pnpm test:e2e`, scripts/dev/e2e-live.mjs, which starts the app on an empty database and
 * sets E2E_BASE_URL and the first administrator). `flow` runs first and once: it signs in, imports, corrects and closes a
 * month; `flows` (revisions, conflicts, the old-format switch, re-close, refusals, issues, roles, keyboard) and
 * `pages` (every page) then run on that data. E2E_ALL_BROWSERS=1 (nightly) opens them in Firefox and Safari's
 * engine too. The check of a deployed instance has its own config (e2e/smoke).
 */
const isCI = Boolean(process.env.CI);

const pages = (name: string, device: Project['use']): Project => ({ name, testMatch: /pages\.spec\.ts$/, use: { ...device }, dependencies: ['flow'] });

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/smoke/**',
  outputDir: './test-results',
  workers: 1,
  forbidOnly: isCI,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  expect: { timeout: 10_000 },
  use: { baseURL: process.env.E2E_BASE_URL, trace: 'retain-on-failure' },
  projects: [
    { name: 'flow', testMatch: /app\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    { name: 'flows', testMatch: /flows\.spec\.ts$/, use: { ...devices['Desktop Chrome'] }, dependencies: ['flow'] },
    pages('pages-chromium', devices['Desktop Chrome']),
    ...(process.env.E2E_ALL_BROWSERS === '1' ? [pages('pages-firefox', devices['Desktop Firefox']), pages('pages-webkit', devices['Desktop Safari'])] : []),
  ],
});
