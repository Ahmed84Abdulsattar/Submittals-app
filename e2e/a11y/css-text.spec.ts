import { join } from 'node:path';
import type { Locator } from '@playwright/test';
import { ACCOUNT_MENU, expect, loginAs, test } from '../helpers';
import { useTheme } from './axe';

/**
 * A11Y-D2 fix (26 Nov 2026): the user-menu initials and the status letters inside the percent bars are drawn by CSS
 * (`before:content-[attr(data-…)]`), so they stay out of the accessible names. Unit tests (jsdom) cannot see pseudo-element
 * content; this checks it in a real browser, light and dark at 1440 px, and saves screenshots to test-results/a11y/css-text/.
 */
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

const OUT = join(process.cwd(), 'test-results', 'a11y', 'css-text');

/** The computed `::before` content of `el` with the quotes removed ('' when CSS draws nothing). */
const beforeText = (el: Locator): Promise<string> =>
  el.evaluate((node) => {
    const content = getComputedStyle(node, '::before').content;
    return content === 'none' || content === 'normal' ? '' : content.replace(/^"|"$/g, '');
  });

for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: the user-menu initials and the percent-bar letters are drawn`, async ({ page, context, baseURL }) => {
    await useTheme(context, theme, baseURL);
    await loginAs(page, 'admin');
    await page.goto('/projects/i128', { waitUntil: 'networkidle' });
    if (theme === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const account = page.getByRole('button', { name: ACCOUNT_MENU });
    const initials = account.locator('[data-initials]');
    await expect(initials).toHaveCount(1);
    const expected = (await initials.getAttribute('data-initials')) ?? '';
    expect(expected, 'data-initials').toMatch(/^\S{1,3}$/);
    expect(await beforeText(initials), 'initials drawn by ::before').toBe(expected);
    await account.screenshot({ path: join(OUT, `${theme}-user-menu.png`) });

    for (const name of ['Status by group', 'By discipline']) {
      const chart = page.getByLabel(name, { exact: true }).first();
      await expect(chart).toBeVisible({ timeout: 30_000 });
      const letters = chart.locator('[data-letter]:not([data-letter=""])');
      expect(await letters.count(), `${name}: letters`).toBeGreaterThan(0);
      for (const letter of await letters.all()) {
        expect(await beforeText(letter), `${name}: letter drawn`).toBe(await letter.getAttribute('data-letter'));
      }
      await chart.screenshot({ path: join(OUT, `${theme}-${name.toLowerCase().replaceAll(' ', '-')}.png`) });
    }
  });
}
