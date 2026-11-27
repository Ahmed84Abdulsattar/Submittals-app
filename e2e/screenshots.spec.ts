import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loginAs, openRow, test } from './helpers';
import { PUBLIC_ROUTES, ROUTES } from './routes';

/** Output folder: test-results/screenshots/$SCREENSHOT_STEP/ (git-ignored; default "dev"). */
const STEP = process.env.SCREENSHOT_STEP ?? 'dev';
const OUT_DIR = join(process.cwd(), 'test-results', 'screenshots', STEP);

/** Chart pages are shot with tall viewports (fullPage resizes the viewport and restarts chart animations). */
const TALL_ROUTES = new Set(['dashboard', 'project-dashboard', 'progress']);

/** Table pages use a real laptop / phone window so the table ends inside it, as the user sees it. */
function viewportsFor(name: string) {
  return TALL_ROUTES.has(name)
    ? ([{ label: '1440', width: 1440, height: 2400 }, { label: '360', width: 360, height: 3200 }] as const)
    : ([{ label: '1440', width: 1440, height: 900 }, { label: '360', width: 360, height: 740 }] as const);
}

// Cold dev-server compiles and the seeding is slow when browsers run in parallel.
test.setTimeout(90_000);
// Animations (count-up, transitions) must never race assertions; motion.spec.ts covers the animated path.
test.use({ reducedMotion: 'reduce' });

test.beforeAll(() => {
  mkdirSync(OUT_DIR, { recursive: true });
});

// Screenshots show real data: the mock API seeds the demo projects on the first request (fresh context); admin session.
for (const route of [...PUBLIC_ROUTES, ...ROUTES]) {
  for (const viewport of viewportsFor(route.name)) {
    test(`${route.name}-${viewport.label} @screenshots`, async ({ page }) => {
      if (route.path !== '/login') await loginAs(page, 'admin');
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(route.path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: join(OUT_DIR, `${route.name}-${viewport.label}.png`),
      });
    });
  }
}

test('register-drawer-1440 @screenshots', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/submittals', { waitUntil: 'networkidle' });
  await openRow(page, /.+/);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT_DIR, 'register-drawer-1440.png') });
});
