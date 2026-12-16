import { expect, loginAs, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

test('the look-ahead lists the coming weeks and opens a submittal in the register', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/look-ahead');
  await expect(page.getByRole('heading', { level: 1, name: 'Look-ahead' })).toBeVisible();
  await page.getByRole('radio', { name: '4 weeks' }).click();
  const table = page.getByRole('table', { name: 'Planned for submission' });
  await expect(table).toBeVisible({ timeout: 30_000 });
  await expect(table.getByText(/^Week of /).first()).toBeVisible();

  await page.getByRole('tab', { name: /^Due back/ }).click();
  const back = page.getByRole('table', { name: 'Due back from the consultant' });
  await expect(back).toBeVisible();
  await back.getByText(/SYN1-SD-/).first().click();
  await expect(page).toHaveURL(/\/submittals\?.*open=/);
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('late submittals are one click away', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/look-ahead');
  await page.getByRole('link', { name: /late to submit$/ }).click();
  await expect(page).toHaveURL(/lateVsPlan=true/);
  await expect(page.getByText('Late vs plan only').first()).toBeVisible();
});

test('the look-ahead page fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, 'viewer');
  await page.goto('/look-ahead');
  await expect(page.getByRole('tab', { name: /^To submit/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
