import type { Page } from '@playwright/test';
import { expect, loginAs, logout, openRow, projectIdOf, test, uploadLog } from './helpers';
import { MS_PROJECT_NAME, msSampleFile, msSampleFileWithRemarks } from './workbooks';

// Reconciliation on sync (ADR-0012): Excel now matches the correction -> auto-resolve; Excel changed the field -> conflict.
test.setTimeout(150_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1200 } });

const REF = 'iXXX-MS-GEN-0001';
const CORRECTED = 'Corrected by the e2e suite';
const REASON = 'Remarks column carried the reply of another submittal.';

/** Admin imports the Material sample and gives the Technical Manager access; the Technical Manager corrects Remarks. */
async function correctRemarks(page: Page): Promise<string> {
  await loginAs(page, 'admin');
  await uploadLog(page, msSampleFile(), { members: ['tm'] });
  await logout(page);

  await loginAs(page, 'tm');
  const id = await projectIdOf(page, MS_PROJECT_NAME);
  await page.goto(`/submittals?project=${id}&logType=MS&q=${REF}`);
  const drawer = await openRow(page, REF);
  await drawer.getByRole('button', { name: /^Correct field: Remarks/ }).click();
  const form = page.getByRole('dialog', { name: 'Correct field' });
  await form.getByLabel('New value').fill(CORRECTED);
  await form.getByLabel('Reason').fill(REASON);
  await form.getByRole('button', { name: 'Save correction' }).click();
  await expect(form).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText('Corrected in app').first()).toBeVisible({ timeout: 10_000 });
  // The open drawer has a scrim over the account menu: close it before switching user.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await logout(page);
  return id;
}

async function resync(page: Page, remarks: string): Promise<void> {
  await loginAs(page, 'admin');
  await uploadLog(page, msSampleFileWithRemarks(REF, remarks));
  await logout(page);
}

test('a later Excel that matches the correction resolves it automatically', async ({ page }) => {
  const id = await correctRemarks(page);
  await resync(page, CORRECTED);

  await loginAs(page, 'tm');
  await page.goto(`/submittals?project=${id}&logType=MS&q=${REF}`);
  const drawer = await openRow(page, REF);
  await drawer.getByRole('tab', { name: 'Corrections' }).click();
  await expect(drawer.getByText('Excel now matches the correction')).toBeVisible();
  await expect(drawer.getByText('Resolved').first()).toBeVisible();
  await page.goto(`/submittals/corrections?project=${id}`);
  await expect(page.getByRole('button', { name: /^Keep correction: / })).toHaveCount(0);
});

test('a later Excel that changes the field raises a conflict the Technical Manager decides', async ({ page }) => {
  const id = await correctRemarks(page);
  await resync(page, 'Edited in Excel by the e2e suite');

  await loginAs(page, 'tm');
  await page.goto(`/submittals/corrections?project=${id}`);
  const accept = page.getByRole('button', { name: new RegExp(`^Accept Excel: .* on ${REF}`) });
  await expect(accept).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Edited in Excel by the e2e suite').first()).toBeVisible();
  // While the conflict is open the correction still applies in the register.
  await page.goto(`/submittals?project=${id}&logType=MS&q=${REF}`);
  await expect(page.getByText('Corrected in app').first()).toBeVisible({ timeout: 10_000 });

  await page.goto(`/submittals/corrections?project=${id}`);
  await accept.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('heading', { name: 'No open conflicts' })).toBeVisible({ timeout: 15_000 });
});
