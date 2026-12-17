import { expect, loginAs, openFile, openFiles, openProjectSettings, test, uploadLegacyLog, uploadLog } from './helpers';
import { legacySdFile, SD_EXPECTED, sdSyntheticFile, sdUnifiedFileFor } from './workbooks';

test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1200 } });

test('uploading a log reads it first (summary), then imports it in one step', async ({ page }) => {
  await loginAs(page, 'admin');
  const dialog = await uploadLog(page, sdSyntheticFile(), { checkOnly: true });
  // v4 manifest (§14.3): the detected Project cell names SYN1 and says it is new; "To add" holds the row count.
  const detected = dialog.getByRole('definition').filter({ hasText: 'SYN1' }).first();
  await expect(detected).toBeVisible();
  await expect(dialog.getByText(/New project SYN1 · created when you import/)).toBeVisible();
  const numbers = dialog.getByRole('region', { name: 'What will be imported' });
  await expect(numbers.locator('div').filter({ hasText: 'To add' }).locator('dd')).toHaveText(String(SD_EXPECTED.rowsImported));
  await expect(dialog.getByRole('button', { name: 'Import ' + String(SD_EXPECTED.rowsImported) + ' submittals' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
});

test('a check-only run (summary then Cancel) imports nothing', async ({ page }) => {
  await loginAs(page, 'admin');
  const dialog = await uploadLog(page, sdSyntheticFile(), { checkOnly: true });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog.getByText('Drop an Excel log here')).toBeVisible();
});

test('legacy upload, then the first unified file is held (LEGACY_SWITCH) until the admin confirms', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/import', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Import' })).toBeVisible();

  await uploadLegacyLog(page, legacySdFile(), { code: 'i121', name: 'Palm Court' });

  // The first unified Shop Drawing file of the same project is held: the legacy rows will be retired.
  const dialog = await uploadLog(page, sdUnifiedFileFor('i121'));
  await expect(dialog.getByRole('region', { name: 'File read, not used yet' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).first().click();
  await expect(dialog).toHaveCount(0);
  // The Import hub lists the waiting file under "Needs your attention".
  await page.goto('/import', { waitUntil: 'networkidle' });
  const attention = page.getByRole('region', { name: 'Needs your attention' });
  await expect(attention.getByText('1 file is waiting for you')).toBeVisible({ timeout: 30_000 });
  await expect(attention.getByText(/puts the old-format log aside \(\d+ submittals?\)/)).toBeVisible();
  await attention.getByRole('button', { name: /^Confirm / }).click();
  // Nothing changes before the administrator has read what happens to which log.
  const question = page.getByRole('dialog', { name: 'Use this file?' });
  await expect(question.getByText(/^i121 · /)).toBeVisible();
  await expect(question.getByText('Shop Drawings', { exact: true })).toBeVisible();
  await expect(question.getByText(/stay as history and no longer count/)).toBeVisible();
  await question.getByRole('button', { name: 'Confirm and use this file' }).click();
  await expect(question).toHaveCount(0);
  // The waiting file is gone; the old-format file's rows to review (D33) can still be listed, so not "All clear".
  await expect(attention.getByText('1 file is waiting for you')).toHaveCount(0, { timeout: 30_000 });
});

test('only an admin can confirm a LEGACY_SWITCH hold', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/import', { waitUntil: 'networkidle' });
  await expect(page.getByRole('region', { name: 'Upload an old-format log (legacy)' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Needs your attention' })).toHaveCount(0);
  // An engineer has the upload button and one line on what it is for.
  await expect(page.getByRole('button', { name: 'Upload Excel' })).toBeVisible();
});

test('the Import hub shows its cards (SharePoint as one line when sync is off) and none of the old sections', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/import', { waitUntil: 'networkidle' });
  for (const name of ['Needs your attention', 'Recent files']) {
    await expect(page.getByRole('region', { name })).toBeVisible();
  }
  // Demo mode has SharePoint off: one caption line instead of a whole card (audit 2026-11-23, drop 2).
  await expect(page.getByText('SharePoint sync is off. Manual upload is the fallback.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'SharePoint connection' })).toHaveCount(0);
  for (const gone of ['Sync runs', 'Source files', 'Pending projects']) await expect(page.getByText(gone, { exact: true })).toHaveCount(0);
});

test('an imported file is In use on the Files page; Undo import states what happens first', async ({ page }) => {
  await loginAs(page, 'admin');
  await uploadLog(page, sdSyntheticFile());
  await openFile(page, 'SYN1');
  await expect(page.getByText('In use', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Undo import' }).click();
  const dialog = page.getByRole('dialog', { name: 'Undo this import?' });
  await expect(dialog.getByText(/will be used again|will have no .* submittals until you upload a file/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await openFiles(page);
  await expect(page.getByRole('row').filter({ hasText: 'SYN1' }).first()).toBeVisible();
});

test('the project page lists the project files and keeps the upload button', async ({ page }) => {
  await loginAs(page, 'admin');
  await uploadLog(page, sdSyntheticFile());
  await openProjectSettings(page, 'SYN1');
  await expect(page.getByRole('button', { name: 'Upload a file for this project' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Files of this project' })).toBeVisible();
});
