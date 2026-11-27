import { defineConfig, devices } from '@playwright/test';

const PORT = 3000;
const baseURL = `http://localhost:${PORT}`;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  // The production smoke suite runs against a deployed URL with its own config (e2e/smoke/playwright.smoke.config.ts).
  // Accessibility (a11y) and cross-browser (compat) suites run nightly with playwright.compat.config.ts (nightly.yml).
  testIgnore: ['**/smoke/**', '**/a11y/**', '**/compat/**'],
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // CI runs after `pnpm build`, so serve the production build; locally use the dev server.
    command: isCI ? 'pnpm --filter @innovo/web start' : 'pnpm --filter @innovo/web dev',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { PORT: String(PORT) },
  },
});
