import type { Page } from '@playwright/test';
import { expect, loginAs, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 } });

const ADDED = 100;

/**
 * The seed has a handful of projects. What the page reads gets 100 more waiting months added to the real answer (the
 * mock API is a service worker, which `page.route` does not see). The added projects have no report of their own.
 */
async function withManyWaiting(page: Page): Promise<void> {
  await page.addInitScript((added) => {
    const read = Response.prototype.json;
    Response.prototype.json = async function json(this: Response): Promise<unknown> {
      const body: unknown = await read.call(this);
      if (!this.url.includes('/months/awaiting-close') || !this.ok) return body;
      const more = Array.from({ length: added }, (_, i) => ({
        project: { id: `many-${i}`, code: `z${String(i).padStart(3, '0')}`, name: i === 70 ? 'Harbour Gate' : `Added Project ${i}` },
        month: '2026-09',
        logTypes: ['SD'],
        autoFreezeOn: null,
      }));
      return { items: [...(body as { items: unknown[] }).items, ...more] };
    };
  }, ADDED);
}

async function openMonthEnd(page: Page): Promise<void> {
  await withManyWaiting(page);
  await loginAs(page, 'admin');
  await page.goto('/month-end');
}

const list = (page: Page) => page.getByRole('list', { name: 'Waiting to be closed' });

test('100 waiting months: the list scrolls by itself, the report starts near the top and a search finds a project', async ({ page }) => {
  await openMonthEnd(page);
  await expect(list(page)).toBeVisible({ timeout: 30_000 });
  expect(await list(page).getByRole('link').count()).toBeGreaterThanOrEqual(ADDED);

  const box = await list(page).boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(768);
  expect(await list(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const report = page.locator('main h2').filter({ hasNotText: 'Waiting to be closed' }).first();
  await expect(report).toBeVisible({ timeout: 30_000 });
  expect((await report.boundingBox())?.y ?? Infinity).toBeLessThan(300);

  await page.getByRole('searchbox', { name: 'Search project' }).fill('harbour');
  await expect(page.getByText(/^1 of \d+$/)).toBeVisible();
  await expect(list(page).getByRole('link')).toHaveAttribute('href', /project=many-70/);

  // Only a project that exists can be opened.
  await page.getByRole('searchbox', { name: 'Search project' }).fill('i128');
  const second = list(page).getByRole('link', { name: /^i128/ }).nth(1);
  await second.click();
  await expect(page).toHaveURL(/project=i128&month=/);
  await expect(second).toHaveAttribute('aria-current', 'true');
});

test('a row shows that it can be chosen: pointer, hover colour and keyboard focus', async ({ page }) => {
  await openMonthEnd(page);
  const row = list(page).getByRole('link').nth(2);
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row).toHaveCSS('cursor', 'pointer');
  const fill = () => row.evaluate((el) => getComputedStyle(el).backgroundColor);
  const rest = await fill();
  await row.hover();
  await expect.poll(fill).not.toBe(rest);
  await list(page).getByRole('link').nth(1).focus();
  await page.keyboard.press('Tab');
  await expect(row).toBeFocused();
  await expect(row).toHaveCSS('outline-style', 'solid');
});

test('on a phone the list is a picker above the report', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openMonthEnd(page);
  const picker = page.getByRole('button', { name: /^Waiting to be closed: \d+/ });
  await expect(picker).toBeVisible({ timeout: 30_000 });
  await expect(list(page)).toBeHidden();
  await picker.click();
  await expect(list(page)).toBeVisible();
  expect((await list(page).boundingBox())?.height ?? Infinity).toBeLessThanOrEqual(400);
  await list(page).getByRole('link').nth(1).click();
  await expect(list(page)).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
