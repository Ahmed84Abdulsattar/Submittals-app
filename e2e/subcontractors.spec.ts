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
const FIRM_KEY = 'alnasrcontractingllc';

/** The directory row of the firm (the name is the second cell, after the rank). */
const firmRow = (page: Page) => page.locator('tbody').getByRole('row').filter({ hasText: FIRM }).first();

test('the directory spans every project; a row opens the subcontractor page (D42)', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/subcontractors');
  await expectTableLoaded(page);
  // All projects by default, one log (Shop Drawings): the Projects column counts the projects they work on.
  await expect(page.getByRole('columnheader', { name: 'Projects' })).toBeVisible();
  const row = firmRow(page);
  await expect(row).toBeVisible();
  await row.getByRole('cell').nth(1).click();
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
