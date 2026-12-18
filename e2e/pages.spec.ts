import { useTheme, scan, viewportOf, variantName, VARIANTS } from './axe';
import { CHOSEN_PASSWORD, expect, firstAdmin, signIn, test } from './helpers';
import { MATERIALS } from './workbooks';

/**
 * Every page on the data app.spec.ts left: it opens without an error, never scrolls sideways and has no serious WCAG 2.1
 * A / AA finding (axe), in the light theme on a laptop and the dark one on a phone.
 */
test.setTimeout(300_000);
test.use({ reducedMotion: 'reduce' });

const PAGES = [
  { path: '/', name: 'dashboard' },
  { path: `/projects/${MATERIALS.code}?logType=MS`, name: 'project-dashboard' },
  { path: '/progress', name: 'progress' },
  { path: '/look-ahead', name: 'look-ahead' },
  { path: '/updates', name: 'updates' },
  { path: '/month-end', name: 'month-end' },
  { path: '/submittals?logType=MS', name: 'submittals' },
  { path: '/submittals/corrections', name: 'corrections' },
  { path: '/import', name: 'import' },
  { path: '/import/files', name: 'files' },
  { path: '/import/review', name: 'rows-to-review' },
  { path: '/projects', name: 'projects' },
  { path: `/projects/${MATERIALS.code}/settings`, name: 'project-settings' },
  { path: '/issues', name: 'issues' },
  { path: '/lessons', name: 'lessons' },
  { path: '/packages', name: 'packages' },
  { path: '/subcontractors', name: 'subcontractors' },
  { path: '/users', name: 'users' },
  { path: '/change-password', name: 'change-password' },
] as const;

for (const variant of VARIANTS) {
  test.describe(variantName(variant), () => {
    test.use({ viewport: viewportOf(variant) });
    test.beforeEach(async ({ context, baseURL }) => {
      await useTheme(context, variant.theme, baseURL);
    });

    test('sign-in', async ({ page }, info) => {
      await page.goto('/login');
      await expect(page.getByLabel('Email')).toBeVisible();
      await scan(page, info, 'login');
    });

    test('every page of the app', async ({ page }, info) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(`${page.url()}: ${error.message}`));
      page.on('console', (message) => {
        if (/Content.Security.Policy/i.test(message.text())) errors.push(`${page.url()}: ${message.text()}`);
      });
      await signIn(page, { email: firstAdmin().email, password: CHOSEN_PASSWORD });
      for (const { path, name } of PAGES) {
        await test.step(name, async () => {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
          await scan(page, info, name);
          const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect.soft(sideways, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        });
      }
      expect(errors).toEqual([]);
    });
  });
}
