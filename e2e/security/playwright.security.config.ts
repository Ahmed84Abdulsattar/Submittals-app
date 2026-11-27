import { defineConfig, devices } from '@playwright/test';

/**
 * Browser-side security checks (penetration test, D63): stored XSS rendering, CSP, and the owner's "dev tools" questions (D59).
 * Runs the BUILT web app (`next start`, production mode, so the production CSP applies) on its own port, so it never
 * clashes with the main e2e suite (3000) or a running app. The build in apps/web/.next must be a demo build
 * (ALLOW_DEMO_BUILD=1, mock API in the browser) for xss-render.spec.ts; devtools.spec.ts also scans a live build.
 *
 *   pnpm --filter @innovo/web build            # with ALLOW_DEMO_BUILD=1 for the mock API
 *   pnpm exec playwright test -c e2e/security/playwright.security.config.ts
 */
/** Read by csp.spec.ts and devtools.spec.ts, which skip themselves under the main e2e config (dev server). */
process.env['SECURITY_E2E'] = '1';
const PORT = Number(process.env.SECURITY_E2E_PORT ?? 3200);
const baseURL = `http://localhost:${PORT}`;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: '.',
  testMatch: /\.spec\.ts$/,
  outputDir: '../../test-results/security',
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  timeout: 90_000,
  reporter: isCI ? [['github'], ['html', { open: 'never', outputFolder: '../../playwright-report/security' }]] : [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --filter @innovo/web exec next start -p ${PORT}`,
    url: `${baseURL}/login`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
