import { chooseOption, expect, loginAs, openMonths, test, type AccountKey, selectProject } from './helpers';
import type { Page } from '@playwright/test';

// Clock pinned to 2026-10-19: 2026-10 is the live month; the seed closes 2026-08 and 2026-09 for Tower Residences only (ADR-0010).
test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1400 } });

async function openProgress(page: Page, who: AccountKey, project?: string): Promise<void> {
  await loginAs(page, who);
  await page.goto('/progress');
  await expect(page.getByRole('button', { name: /, choose a month$/ })).toBeVisible({ timeout: 30_000 });
  if (project !== undefined) {
    await selectProject(page, project);
    await expect(page.getByRole('heading', { level: 1 }).locator('xpath=following::p[1]')).toHaveText(project);
  }
}

test('the current month is live and cannot be closed', async ({ page }) => {
  await openProgress(page, 'admin');
  await expect(page.getByLabel('Live: Current month, figures update with every sync').first()).toBeVisible();
  await openMonths(page);
  await expect(page.getByRole('link', { name: 'Review and close: October 2026' })).toHaveCount(0);
});

test('an ended month is checked, written up and closed with one click on Month-end, then read-only on Progress', async ({ page }) => {
  await openProgress(page, 'admin', 'Palm Court');
  // Palm Court has a Material log only: the page opens on it and offers no Log switch.
  await expect(page.getByRole('radiogroup', { name: 'Log' })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: /not been closed yet/ })).toBeVisible();
  await openMonths(page);
  await page.getByRole('link', { name: 'Review and close: July 2026', exact: true }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Month-end' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('table', { name: 'Figures of the month by log' })).toBeVisible({ timeout: 30_000 });
  const note = 'Curtain wall samples were late; a second supplier was approved.';
  await page.getByLabel('Technical issues and how they were solved').fill(note);
  await page.getByRole('button', { name: 'Confirm and close July 2026' }).click();
  await expect(page.getByText(/July 2026 is closed$/)).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: 'Open the report' }).click();
  await expect(page.getByText(note)).toBeVisible({ timeout: 30_000 });
  await openMonths(page);
  await expect(page.getByRole('link', { name: 'Review and close: July 2026', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Re-close July 2026' })).toBeVisible();
  // Read-only: a closed month offers no delete or reopen.
  await expect(page.getByRole('button', { name: /^(edit|delete|reopen)/i })).toHaveCount(0);
});

test('re-closing a closed month needs a reason and keeps every version', async ({ page }) => {
  await openProgress(page, 'admin', 'Tower Residences');
  await openMonths(page);
  await page.getByRole('button', { name: 'Re-close September 2026' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Re-close month' }).click();
  // Without a reason the dialog stays open and shows the validation message.
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/reason|characters/i).first()).toBeVisible();

  const reason = 'Excel corrected after the first close.';
  await dialog.getByLabel(/^Reason/).fill(reason);
  await dialog.getByRole('button', { name: 'Re-close month' }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  await openMonths(page);
  await page.getByRole('button', { name: 'September 2026', exact: true }).click();
  await expect(page.getByText(reason).first()).toBeVisible();
});

for (const who of ['tm', 'engineer', 'viewer'] as const) {
  test(`${who} sees months but no close or re-close button`, async ({ page }) => {
    await openProgress(page, who);
    await openMonths(page);
    await expect(page.getByRole('button', { name: /^Re-close / })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^Review and close/ })).toHaveCount(0);
  });
}

test('the old months of a project are closed together and marked as reconstructed', async ({ page }) => {
  await openProgress(page, 'admin', 'Palm Court');
  await page.getByRole('link', { name: 'Review and close' }).first().click();
  await page.getByRole('button', { name: 'Close old months together' }).click();
  const dialog = page.getByRole('dialog');
  await chooseOption(dialog.getByLabel('Up to and including'), { label: 'August 2026' });
  await expect(dialog.getByRole('listitem').last()).toContainText('August 2026');
  await dialog.getByLabel('Reason').fill('Months from before the app was used');
  await dialog.getByRole('button', { name: /^Close \d+ months$/ }).click();
  await expect(page.getByText(/i121: \d+ months closed/)).toBeVisible({ timeout: 30_000 });

  await page.goto('/progress?month=2026-08');
  await expect(page.getByText('Reconstructed at go-live').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('table', { name: 'Change since July 2026' })).toBeVisible();
});
