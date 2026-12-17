import { expect, expectTableLoaded, loginAs, selectProject, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

test('the packages of a log add up, and a package opens its submittals in the register (ADR-0023)', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/packages');
  const table = page.getByRole('table', { name: 'Packages, Shop Drawings' });
  await expect(table).toBeVisible({ timeout: 30_000 });
  await expectTableLoaded(page);

  // The Total cell is a Figure: its final value is in data-figure.
  const totals = await table.locator('tbody tr').evaluateAll((rows) =>
    rows.map((row) => Number(row.querySelectorAll('td')[1]?.querySelector('[data-figure]')?.getAttribute('data-figure')?.replace(/,/g, ''))),
  );
  const all = totals.pop();
  expect(totals.length).toBeGreaterThan(0);
  expect(totals.reduce((sum, n) => sum + n, 0)).toBe(all);

  await table.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/submittals\?.*location1=/);
  await expectTableLoaded(page);

  // Anywhere else on the row opens the same.
  await page.goBack();
  await expectTableLoaded(page);
  await table.locator('tbody tr').first().getByRole('cell').nth(1).click();
  await expect(page).toHaveURL(/\/submittals\?.*location1=/);
});

test('a project with only a Material log says that it has no packages', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/packages');
  await expectTableLoaded(page);
  await selectProject(page, 'Palm Court');
  await expect(page.getByText('The Materials log has no packages')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('the packages page fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, 'viewer');
  await page.goto('/packages');
  await expect(page.getByRole('heading', { level: 1, name: 'Packages' })).toBeVisible();
  await expectTableLoaded(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('the impact log shows its issues per category, as a chart and as a table', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/issues');
  await page.getByRole('tab', { name: 'Impact log' }).click();
  const title = 'Issues by impact category';
  await expect(page.getByRole('img', { name: title })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Show as table' }).click();
  await expect(page.getByRole('table', { name: title }).getByRole('row').filter({ hasText: 'Late approval' })).toBeVisible();
});
