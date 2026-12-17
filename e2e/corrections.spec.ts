import type { Page } from '@playwright/test';
import { expect, expectTableLoaded, loginAs, openRow, test, type AccountKey } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

/** D49: the register opens on All projects; the drawer of a row there belongs to that row's own project. */
async function openDrawerOnRegister(page: Page) {
  await page.goto('/submittals');
  await expectTableLoaded(page);
  await expect(page.getByRole('main').getByRole('combobox', { name: 'Project', exact: true })).toHaveAttribute('data-value', '');
  await expect(page.getByRole('columnheader', { name: 'Project', exact: true })).toBeVisible();
  return openRow(page, /.+/);
}

test('only the Technical Manager can correct a field, with a required reason', async ({ page }) => {
  await loginAs(page, 'tm');
  const drawer = await openDrawerOnRegister(page);
  await drawer.getByRole('button', { name: /^Correct field: Remarks/ }).click();

  const form = page.getByRole('dialog', { name: 'Correct field' });
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Field')).toHaveValue('Remarks');
  await form.getByLabel('New value').fill('Corrected by the e2e suite');

  // Reason too short (min 10 characters): refused with a field error, nothing saved.
  await form.getByLabel('Reason').fill('short');
  await form.getByRole('button', { name: 'Save correction' }).click();
  await expect(form.getByText('Give a reason of at least 10 characters.')).toBeVisible();
  await expect(page.getByText('Corrected in app')).toHaveCount(0);

  await form.getByLabel('Reason').fill('Remarks column carried the reply of another submittal.');
  await form.getByRole('button', { name: 'Save correction' }).click();
  await expect(form).toHaveCount(0, { timeout: 15_000 });

  await expect(page.getByText('Corrected in app').first()).toBeVisible({ timeout: 15_000 });
  // The drawer shows the correction history: Excel value next to the corrected one.
  await page.getByRole('dialog').getByRole('tab', { name: 'Corrections' }).click();
  const history = page.getByRole('dialog').getByRole('list', { name: 'Correction history' });
  await expect(history).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Corrected by the e2e suite').first()).toBeVisible();
});

for (const who of ['admin', 'engineer', 'viewer'] as const satisfies readonly AccountKey[]) {
  test(`${who} has no Correct field action`, async ({ page }) => {
    await loginAs(page, who);
    const drawer = await openDrawerOnRegister(page);
    await expect(drawer.getByRole('button', { name: /^Correct field: / })).toHaveCount(0);
  });
}

test('the conflict list shows the seeded Excel-changed correction and the TM decides', async ({ page }) => {
  await loginAs(page, 'tm');
  await page.goto('/submittals/corrections');
  const keep = page.getByRole('button', { name: /^Keep correction: / }).first();
  await expect(keep).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Edited in Excel after the correction').first()).toBeVisible();
  await keep.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('heading', { name: 'No open conflicts' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: /^Keep correction: / })).toHaveCount(0, { timeout: 15_000 });

  // The kept correction is in force: listed with its Excel row, and in the export.
  await page.getByRole('tab', { name: /^In force/ }).click();
  await expect(page.getByText('Remarks column carried the reply of another submittal.').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^MS Log, row \d+$/).first()).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to Excel' }).click();
  expect((await download).suggestedFilename()).toContain('corrections');
});

test('a viewer is kept out of the conflict review actions', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/submittals/corrections');
  await expect(page.getByRole('button', { name: /^(Keep correction|Accept Excel): / })).toHaveCount(0);
});

test('everyone who sees the project reads the corrections; the conflicts stay with the Technical Manager', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/submittals/corrections');
  await expect(page.getByRole('tab', { name: /^In force/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('main').getByRole('combobox', { name: 'Project', exact: true })).toHaveAttribute('data-value', '');
  await expect(page.getByRole('button', { name: /^Withdraw/ })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /^Conflicts/ })).toHaveCount(0);
  // A link to the conflicts says why they are closed to others.
  await page.goto('/submittals/corrections?tab=conflicts');
  await expect(page.getByText('Only the Technical Manager decides conflicts')).toBeVisible();
});
