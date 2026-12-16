import type { Page } from '@playwright/test';
import { expect, expectTableLoaded, loginAs, logRadio, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

/**
 * Seed (apps/web/src/mocks/seed-subcontractors.ts, D42): the rows whose Ref. has an STR or CIV segment (D48 disciplines STU
 * and CIVIL) in the Shop Drawing logs of Tower Residences
 * and Marina Heights name "Al Nasr Contracting LLC", spelled differently per project ("AL NASR CONTRACTING L.L.C.",
 * "Al-Nasr Contracting LLC"); after normalising (ADR-0015 C) it is one subcontractor with the key below.
 */
const FIRM = /al[\s-]?nasr contracting/i;
const FIRM_KEY = 'alnasrcontracting';

/** The directory row of the firm (the name is the first cell). */
const firmRow = (page: Page) => page.locator('tbody').getByRole('row').filter({ hasText: FIRM }).first();

test('the directory spans every project; a row opens the subcontractor page (D42)', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/subcontractors');
  await expectTableLoaded(page);
  // All projects by default, one log (Shop Drawings). Below 1536 px the number of projects stands under the name.
  const row = firmRow(page);
  await expect(row.getByRole('cell').first()).toContainText('2 projects');
  await row.getByRole('cell').first().click();
  await expect(page).toHaveURL(new RegExp(String.raw`/subcontractors/${FIRM_KEY}(\?|$)`));
  await expect(page.getByRole('heading', { level: 1, name: FIRM })).toBeVisible({ timeout: 30_000 });
});

test('a subcontractor page lists their records across projects; a project shows their figures on it', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto(`/subcontractors/${FIRM_KEY}`);
  await expect(page.getByRole('heading', { level: 1, name: FIRM })).toBeVisible({ timeout: 30_000 });
  await expect(logRadio(page, 'Shop Drawings')).toHaveAttribute('aria-checked', 'true');

  // Their figures per project, side by side: both projects that spell the name differently.
  const perProject = page.getByRole('table', { name: 'Their figures per project' });
  const projectRows = perProject.locator('tbody').getByRole('row');
  await expect(projectRows.filter({ hasText: 'Tower Residences' })).toHaveCount(1);
  await expect(projectRows.filter({ hasText: 'Marina Heights' })).toHaveCount(1);

  // Every record across projects: the records table holds rows of both project codes.
  const records = page.getByRole('table', { name: 'Their submittals · All projects' });
  await expect(records.locator('tbody').getByRole('row').first()).toBeVisible({ timeout: 30_000 });
  await expect(records.locator('tbody').getByRole('row').filter({ hasText: 'i128' }).first()).toBeVisible();
  await expect(records.locator('tbody').getByRole('row').filter({ hasText: 'i125' }).first()).toBeVisible();
  await expect(page.getByText('Monthly progress · All projects')).toBeVisible();

  // Pick Marina Heights: the page focuses on it (?project=), the ledger is their KPIs there, records and history follow.
  const marina = projectRows.filter({ hasText: 'Marina Heights' });
  // The Total cell is a Figure: its final value is in data-figure (the glyphs may still be tweening).
  const total = (await marina.getByRole('cell').nth(1).locator('[data-figure]').getAttribute('data-figure')) ?? '';
  expect(total).toMatch(/^\d[\d,]*$/);
  await marina.click();
  await expect(page).toHaveURL(/[?&]project=/);
  await expect(marina).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('kpi-approved')).toContainText(new RegExp(String.raw`of\s+${total}(?!\d)`), { timeout: 30_000 });
  const onMarina = page.getByRole('table', { name: 'Their submittals · On Marina Heights' });
  await expect(onMarina.locator('tbody').getByRole('row').first()).toBeVisible({ timeout: 30_000 });
  await expect(onMarina.locator('tbody').getByRole('row').filter({ hasText: 'i128' })).toHaveCount(0);
  await expect(page.getByText('Monthly progress · On Marina Heights')).toBeVisible();
  // Their history across projects stays on the page: both projects are still listed side by side.
  await expect(projectRows).toHaveCount(2);

  // A record opens the register drawer of its own project.
  await onMarina.locator('tbody').getByRole('row').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a subcontractor page shows their logs side by side, how they perform and what needs attention', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto(`/subcontractors/${FIRM_KEY}`);
  const logs = page.getByRole('region', { name: 'Their logs' });
  await expect(logs.getByRole('listitem')).toHaveCount(3, { timeout: 30_000 });
  await expect(logs.getByRole('button', { name: /^Shop Drawings/ })).toHaveAttribute('aria-pressed', 'true');

  await expect(page.getByTestId('performance-place')).toContainText(/\d+ of \d+|Not ranked/);
  await expect(page.getByTestId('performance-place')).toContainText(/submittal/);
  await expect(page.getByTestId('performance-first-time')).toContainText('Whole log');
  await expect(page.getByTestId('performance-rejection')).toContainText(/target/);

  // A row of a list opens that submittal in the register.
  const tab = page.getByRole('tab', { name: /^Under review/ });
  await tab.click();
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByText('Nothing is under review.').or(panel.getByRole('listitem').first())).toBeVisible({ timeout: 30_000 });
  if ((await panel.getByRole('listitem').count()) > 0) {
    await panel.getByRole('listitem').first().getByRole('link').click();
    await expect(page).toHaveURL(/\/submittals\?.*open=/);
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 30_000 });
  }
});

test('the subcontractor page fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, 'engineer');
  await page.goto(`/subcontractors/${FIRM_KEY}`);
  await expect(page.getByTestId('performance-place')).toBeVisible({ timeout: 30_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an admin merges two names of one subcontractor and undoes it (ADR-0015 A2)', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/subcontractors');
  await expectTableLoaded(page);
  const rows = page.locator('tbody').getByRole('row').filter({ hasNotText: '(none)' });
  const other = rows.filter({ hasNotText: FIRM }).first();
  const otherName = ((await other.getByRole('cell').first().locator('.line-clamp-2').textContent()) ?? '').trim();
  const before = await rows.count();

  await page.getByRole('button', { name: 'Merged names' }).click();
  await page.getByRole('button', { name: 'Merge two names' }).click();
  const dialog = page.getByRole('dialog');
  const choose = async (label: RegExp, name: string) => {
    const box = dialog.getByRole('combobox', { name: label });
    await expect(box).toBeEnabled({ timeout: 30_000 });
    await box.fill(name);
    await page.getByRole('option', { name }).first().click();
  };
  await choose(/^Name to merge/, otherName);
  await choose(/^Counts as/, 'Nasr Contracting');
  await dialog.getByRole('textbox', { name: /^Reason/ }).fill('Same firm, written differently');
  await dialog.getByRole('button', { name: 'Merge names' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  const merge = page.getByRole('list', { name: 'Merged names' }).getByRole('listitem').filter({ hasText: otherName });
  await expect(merge).toContainText('Same firm, written differently');
  await expect(rows).toHaveCount(before - 1, { timeout: 30_000 });

  await merge.getByRole('button', { name: /^Undo/ }).click();
  await dialog.getByRole('textbox', { name: /^Reason/ }).fill('Two firms after all');
  await dialog.getByRole('button', { name: 'Undo merge' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(rows).toHaveCount(before, { timeout: 30_000 });
});

test('searching subcontractors narrows the table and shows an empty state', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/subcontractors');
  await expectTableLoaded(page);
  // v4: the search sits in the toolbar (shared SearchField); the placeholder may change, the searchbox stays.
  await page.getByPlaceholder('Search name').or(page.getByRole('searchbox')).first().fill('zzz-no-such-subcontractor');
  await expect(page.getByText('No subcontractors match')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expectTableLoaded(page);
});
