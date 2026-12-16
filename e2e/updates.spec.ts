import { expect, loginAs, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

test('updates list what the files changed and open a submittal in the register', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/updates');
  await expect(page.getByRole('heading', { level: 1, name: 'Updates' })).toBeVisible();
  await expect(page.getByText(/^Latest file with a change: /)).toBeVisible({ timeout: 30_000 });
  const first = page.getByRole('table').first();
  await expect(first).toBeVisible();
  await first.getByText(/Rev \d/).first().click();
  await expect(page).toHaveURL(/\/submittals\?.*open=/);
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the mistakes of a log say what to do in the Excel, on a phone too', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, 'viewer');
  await page.goto('/updates');
  await page.getByRole('tab', { name: /^To fix in the Excel/ }).click();
  await expect(page.getByText(/something to put right|No mistakes found/)).toBeVisible({ timeout: 30_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
