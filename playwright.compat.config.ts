import { defineConfig, devices, type Project } from '@playwright/test';

/**
 * Compatibility (test plan D60/D63): a compact cross-browser suite (e2e/compat/) on Chromium (Chrome / Edge engine),
 * Firefox and WebKit (Safari engine) plus phone and tablet viewports, and the accessibility suite (e2e/a11y/, axe, WCAG
 * 2.1 A + AA) on Chromium. Both run on the demo build (in-browser mock API, clock pinned by e2e/helpers.ts).
 *
 * Usage (after `pnpm --filter @innovo/web build` in demo mode, NEXT_PUBLIC_API_MODE unset):
 *   pnpm exec playwright test -c playwright.compat.config.ts                         # everything
 *   pnpm exec playwright test -c playwright.compat.config.ts --project=compat-webkit # one engine
 *   pnpm exec playwright test -c playwright.compat.config.ts --project=a11y          # accessibility only
 * Env: COMPAT_PORT (default 3330; never 3000 / 3100 / 4000), COMPAT_BASE_URL (use a server that is already running,
 * no web server is started), COMPAT_WORKERS (default 2: this suite also runs on low-memory laptops),
 * COMPAT_EDGE=1 adds the installed Microsoft Edge (channel msedge, Windows / macOS only).
 */
const PORT = Number(process.env.COMPAT_PORT ?? 3330);
const external = process.env.COMPAT_BASE_URL?.trim().replace(/\/+$/, '') || undefined;
const baseURL = external ?? `http://localhost:${PORT}`;
const isCI = Boolean(process.env.CI);

const COMPAT = /compat[\\/].*\.spec\.ts$/;
const A11Y = /a11y[\\/].*\.spec\.ts$/;
const DESKTOP = { width: 1440, height: 900 };

const compat = (name: string, use: Project['use']): Project => ({ name: `compat-${name}`, testMatch: COMPAT, use });

const projects: Project[] = [
  compat('chromium', { ...devices['Desktop Chrome'], viewport: DESKTOP }),
  compat('firefox', { ...devices['Desktop Firefox'], viewport: DESKTOP }),
  compat('webkit', { ...devices['Desktop Safari'], viewport: DESKTOP }),
  // Android-like phone: Chromium with touch at 360 x 800 (the smallest width the app supports, CONTRIBUTING.md §5).
  compat('android-360', { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } }),
  // iPhone-like phone: WebKit with touch at 390 x 844.
  compat('iphone-390', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }),
  // Tablet: WebKit with touch at 768 x 1024 (the side panel's breakpoint).
  compat('tablet-768', { ...devices['iPad Mini'], viewport: { width: 768, height: 1024 } }),
  { name: 'a11y', testMatch: A11Y, use: { ...devices['Desktop Chrome'], viewport: DESKTOP } },
];
if (process.env.COMPAT_EDGE === '1') projects.splice(1, 0, compat('edge', { ...devices['Desktop Edge'], channel: 'msedge', viewport: DESKTOP }));

export default defineConfig({
  testDir: './e2e',
  testMatch: [COMPAT, A11Y],
  outputDir: './test-results/compat',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: Number(process.env.COMPAT_WORKERS ?? 2),
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: isCI
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report/compat' }], ['json', { outputFile: 'test-results/compat-results.json' }]]
    : [['list'], ['json', { outputFile: 'test-results/compat-results.json' }]],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects,
  webServer: external
    ? undefined
    : {
        // Serves the existing production build of apps/web (demo mode) on its own port; it never rebuilds.
        command: `pnpm --filter @innovo/web exec next start -p ${PORT}`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
