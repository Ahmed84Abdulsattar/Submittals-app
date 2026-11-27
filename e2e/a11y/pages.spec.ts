import { expect, loginAs, test } from '../helpers';
import { PUBLIC_ROUTES, ROUTES } from '../routes';
import { scan, useTheme, VARIANTS, variantName, viewportOf } from './axe';

/**
 * axe (WCAG 2.1 A + AA) on every main page of e2e/routes.ts, plus the sign-in and change-password pages, in light and
 * dark at 1440 and 360 px. Motion is reduced so no element is caught mid-fade (a false contrast result).
 */
test.use({ reducedMotion: 'reduce' });

const SIGNED_IN = [...ROUTES, { path: '/change-password', name: 'change-password' }] as const;

for (const variant of VARIANTS) {
  test.describe(variantName(variant), () => {
    test.use({ viewport: viewportOf(variant) });
    test.beforeEach(async ({ context, baseURL }) => {
      await useTheme(context, variant.theme, baseURL);
    });

    for (const route of PUBLIC_ROUTES) {
      test(`page ${route.path}`, async ({ page }, info) => {
        await page.goto(route.path, { waitUntil: 'networkidle' });
        await expect(page.getByRole('main')).toBeVisible();
        await scan(page, info, route.name);
      });
    }

    for (const route of SIGNED_IN) {
      test(`page ${route.path}`, async ({ page }, info) => {
        await loginAs(page, 'admin');
        await page.goto(route.path, { waitUntil: 'networkidle' });
        await expect(page.getByRole('main')).toBeVisible();
        if (variant.theme === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        await scan(page, info, route.name);
      });
    }

    test('page 404', async ({ page }, info) => {
      await loginAs(page, 'admin');
      await page.goto('/no-such-page', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
      await scan(page, info, 'not-found');
    });
  });
}
