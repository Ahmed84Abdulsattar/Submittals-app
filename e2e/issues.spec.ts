import type { Page } from '@playwright/test';
import { expect, expectTableLoaded, loginAs, openRow, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

/** Names of the seeded demo projects: none may appear on the company-wide Issues page itself (D46). */
const SEED_PROJECT_NAMES = /Tower Residences|Marina Heights|Palm Court|Harbour Gate/;

/** D46: no project picker, column or project name on the page; only the form of an issue names projects (ADR-0017 A1). */
async function expectNoProjectControl(page: Page): Promise<void> {
  const main = page.getByRole('main');
  await expect(main.getByRole('combobox', { name: /project/i })).toHaveCount(0);
  await expect(main.getByLabel('Project', { exact: true })).toHaveCount(0);
  await expect(main.getByRole('columnheader', { name: /project/i })).toHaveCount(0);
  await expect(main.getByText(SEED_PROJECT_NAMES)).toHaveCount(0);
}

test('an engineer creates an issue and edits another', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/issues');
  await expectTableLoaded(page);

  await page.getByRole('button', { name: 'New issue' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill('Crane access blocked by e2e');
  // D57: no status field; a new issue starts Open.
  await expect(form.getByText('A new issue starts as Open.')).toBeVisible();
  await form.getByRole('button', { name: /^(save|create)/i }).click();
  await expect(page.getByText('Issue created')).toBeVisible();
  await page.getByRole('searchbox').fill('Crane access blocked by e2e');
  const created = page.getByRole('row').filter({ hasText: 'Crane access blocked by e2e' });
  await expect(created).toBeVisible();
  await expect(created).toContainText('Open');

  // Close it, then reopen it: the status reads Closed, then Reopened (first letter capital only).
  const own = await openRow(page, /Crane access blocked by e2e/);
  await own.getByRole('button', { name: 'Close issue' }).click();
  await expect(own.getByRole('group', { name: 'Status' })).toContainText('Closed');
  await own.getByRole('button', { name: 'Reopen issue' }).click();
  await expect(own.getByRole('group', { name: 'Status' })).toContainText('Reopened');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('searchbox').fill('');
  const drawer = await openRow(page, /.+/);
  await drawer.getByLabel('Title').fill('Edited by e2e');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Issue saved').first()).toBeVisible();
});

test('issues are company-wide: no Project control on the page or the sheets; the form may name projects (D46, ADR-0017 A1)', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/issues', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expectTableLoaded(page);
  await expectNoProjectControl(page);

  await page.getByRole('tab', { name: 'Impact log' }).click();
  await expectTableLoaded(page);
  await expectNoProjectControl(page);

  // The form offers the projects the user can open, none chosen: naming one is optional.
  await page.getByRole('button', { name: 'New issue' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill('Delay on one project by e2e');
  const project = form.getByRole('checkbox', { name: SEED_PROJECT_NAMES }).first();
  await expect(project).not.toBeChecked();
  await project.check();
  await form.getByRole('button', { name: /^(save|create)/i }).click();
  await expect(page.getByText('Issue created')).toBeVisible();

  await page.getByRole('searchbox').fill('Delay on one project by e2e');
  const saved = await openRow(page, /Delay on one project by e2e/);
  await expect(saved.getByRole('checkbox', { name: SEED_PROJECT_NAMES }).first()).toBeChecked();
});

test('the impact log tab lists issues too', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/issues');
  await page.getByRole('tab', { name: 'Impact log' }).click();
  await expectTableLoaded(page);
});

test('a viewer can read issues but not change them', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/issues');
  await expectTableLoaded(page);
  await expect(page.getByRole('button', { name: 'New issue' })).toHaveCount(0);
  const drawer = await openRow(page, /.+/);
  await expect(drawer.getByText('You can view this issue but not change it.')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expectNoProjectControl(page);
});
