import type { Page } from '@playwright/test';
import { addToPick, expect, expectTableLoaded, loginAs, openRow, selectProject, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

/** Names of the seeded demo projects, as the form of an issue offers them. */
const SEED_PROJECT_NAMES = /Tower Residences|Marina Heights|Palm Court|Harbour Gate/;

/** D46: everyone sees the issues of every project; the Project picker only narrows the list (ADR-0017 A1). */
async function expectAllProjects(page: Page): Promise<void> {
  await expect(page.getByRole('main').getByRole('combobox', { name: 'Project' })).toHaveAttribute('data-value', '');
}

/** The table fits its card (PageScroll marks one that does not). */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  await expect(page.locator('[data-wide="true"]')).toHaveCount(0);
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

test('the list shows every project first and narrows to the issues that name one (D46, ADR-0017 A1)', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/issues', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expectTableLoaded(page);
  await expectAllProjects(page);

  await page.getByRole('tab', { name: 'Impact log' }).click();
  await expectTableLoaded(page);
  await expectAllProjects(page);

  // The form offers the projects the user can open, none chosen: naming one is optional.
  await page.getByRole('button', { name: 'New issue' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill('Delay on one project by e2e');
  await expect(form.getByText('No project named')).toBeVisible();
  await addToPick(form, 'Projects', 'i128');
  await expect(form.getByRole('list', { name: 'Projects: chosen' })).toContainText(SEED_PROJECT_NAMES);
  await form.getByRole('button', { name: /^(save|create)/i }).click();
  await expect(page.getByText('Issue created')).toBeVisible();

  // The row carries the project's code; the list of another project does not have it.
  await page.getByRole('searchbox').fill('Delay on one project by e2e');
  const row = page.getByRole('row').filter({ hasText: 'Delay on one project by e2e' });
  await expect(row).toContainText('i128');
  await selectProject(page, 'Marina Heights');
  await expect(row).toHaveCount(0);
  await selectProject(page, 'Tower Residences');
  await expect(row).toBeVisible();
  const saved = await openRow(page, /Delay on one project by e2e/);
  await expect(saved.getByRole('list', { name: 'Projects: chosen' })).toContainText(SEED_PROJECT_NAMES);
});

test('both sheets fit a 1366 px laptop without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await loginAs(page, 'viewer');
  await page.goto('/issues');
  await expectTableLoaded(page);
  await expectNoSidewaysScroll(page);
  await page.getByRole('tab', { name: 'Impact log' }).click();
  await expectTableLoaded(page);
  await expectNoSidewaysScroll(page);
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
});
