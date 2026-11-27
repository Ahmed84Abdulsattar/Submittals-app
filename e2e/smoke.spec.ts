import type { Page } from '@playwright/test';
import { expect, expectNoHorizontalPageScroll, loginAs, projectCards, test } from './helpers';
import { PUBLIC_ROUTES, ROUTES } from './routes';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce' });

test('the app shell is English and the login page needs no session', async ({ page }) => {
  await page.goto('/');
  // The redirect waits for the in-browser mock API to start and answer 401; that is slower with parallel workers.
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    // The 401 of the not-yet-logged-in probe is expected on the login page.
    if (msg.type() === 'error' && !/401|Unauthenticated/i.test(msg.text())) errors.push(msg.text());
  });
  return errors;
}

for (const route of PUBLIC_ROUTES) {
  test(`route ${route.path} renders without console errors`, async ({ page }) => {
    const errors = collectErrors(page);
    const response = await page.goto(route.path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole('main')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

for (const route of ROUTES) {
  test(`route ${route.path} renders nav and main without console errors (admin)`, async ({ page }) => {
    await loginAs(page, 'admin');
    const errors = collectErrors(page);
    const response = await page.goto(route.path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test.describe('360px mobile width', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  for (const route of [...PUBLIC_ROUTES, ...ROUTES]) {
    test(`${route.path} has no horizontal page scroll`, async ({ page }) => {
      if (route.path !== '/login') await loginAs(page, 'admin');
      await page.goto(route.path, { waitUntil: 'networkidle' });
      await expect(page.getByRole('main')).toBeVisible();
      await expectNoHorizontalPageScroll(page);
    });
  }

  test('/projects stacks one card per row (D47)', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/projects', { waitUntil: 'networkidle' });
    const cards = projectCards(page);
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    expect(await cards.count()).toBeGreaterThan(1);
    // Every card starts at the same inline position and spans the list; each one sits below the previous.
    const boxes = await cards.evaluateAll((items) => items.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    const list = await page.getByRole('list', { name: 'All projects', exact: true }).evaluate((el) => el.getBoundingClientRect().width);
    for (const [i, box] of boxes.entries()) {
      expect(Math.abs(box.left - (boxes[0]?.left ?? 0))).toBeLessThanOrEqual(1);
      expect(box.width).toBeGreaterThanOrEqual(list - 1);
      if (i > 0) expect(box.top).toBeGreaterThanOrEqual((boxes[i - 1]?.bottom ?? 0) - 1);
    }
    await expectNoHorizontalPageScroll(page);
  });

  test('navigation stays usable: the register can be reached', async ({ page }) => {
    await loginAs(page, 'admin');
    // Phones (< 768 px): the side panel is a drawer behind the menu button.
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Register' }).click();
    await expect(page).toHaveURL(/\/submittals/);
  });
});
