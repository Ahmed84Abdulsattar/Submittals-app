import { expect, loginAs, openMonths, test, type AccountKey } from './helpers';
import type { Page } from '@playwright/test';

// Clock pinned to 2026-10-19: 2026-10 is the live month; the seed closes 2026-08 and 2026-09 for Tower Residences only (ADR-0010).
test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1400 } });

async function openProgress(page: Page, who: AccountKey, project?: string): Promise<void> {
  await loginAs(page, who);
  await page.goto('/progress');
  await expect(page.getByRole('button', { name: /, choose a month$/ })).toBeVisible({ timeout: 30_000 });
  if (project !== undefined) {
    await page.getByLabel('Project').selectOption({ label: project });
    await expect(page.getByRole('heading', { level: 1 }).locator('xpath=following::p[1]')).toHaveText(project);
  }
}

test('the current month is live and cannot be closed', async ({ page }) => {
  await openProgress(page, 'admin');
  await expect(page.getByLabel('Live: Current month, figures update with every sync').first()).toBeVisible();
  await openMonths(page);
  await expect(page.getByRole('button', { name: 'Close month: October 2026' })).toHaveCount(0);
});

test('an ended month is flagged not closed; the admin closes it and it becomes read-only', async ({ page }) => {
  await openProgress(page, 'admin', 'Palm Court');
  // Palm Court has a Material log only: the page opens on it and offers no Log switch.
  await expect(page.getByRole('radiogroup', { name: 'Log' })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: /not been closed yet/ })).toBeVisible();
  await openMonths(page);
  await page.getByRole('button', { name: 'Close month: July 2026', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close month' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 30_000 });
  await openMonths(page);
  await expect(page.getByRole('button', { name: 'Close month: July 2026', exact: true })).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Re-close July 2026' })).toBeVisible();
  // Read-only: a closed month offers no edit or delete.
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
    await expect(page.getByRole('button', { name: /^(Close month:|Re-close) / })).toHaveCount(0);
  });
}
