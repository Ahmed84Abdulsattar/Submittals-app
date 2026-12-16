import type { Page } from '@playwright/test';
import { expect, lessonTitleOf, loginAs, openProjectSettings, test, uploadLog, selectProject } from './helpers';
import { SD_EXPECTED, sdSyntheticFile } from './workbooks';

/**
 * v4 craft round 2 (docs/design/v2-direction.md §14, D39): happy paths of the palette, the g-key shortcuts, keyboard
 * triage with undo, type-to-arm delete, the Progress month axis and Lessons read in place.
 * Motion is reduced: the final state is asserted, never the animation.
 */
test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });

/** sd-synthetic-expected.json: rows with a Ref but a missing mandatory value wait in Rows to review (D33). */
const SD_EXPECTED_REVIEW = SD_EXPECTED.rowsInReview ?? 3;

/** Shortcuts are ignored while typing in a field: blur whatever has focus so keys go to the page body. */
async function focusPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  });
}

test('Ctrl+K opens the command palette and jumping to a project opens its dashboard', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/', { waitUntil: 'networkidle' });
  await focusPage(page);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  const input = palette.getByRole('combobox');
  await expect(input).toBeFocused();
  await input.fill('Tower');
  const option = palette.getByRole('option', { name: /i128.*Tower Residences/ }).first();
  await expect(option).toBeVisible({ timeout: 30_000 });
  await option.click();
  await expect(page).toHaveURL(/\/projects\/i128$/);
  await expect(palette).toHaveCount(0);
});

test('Esc closes the palette', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/', { waitUntil: 'networkidle' });
  await focusPage(page);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toHaveCount(0);
});

test('g then r goes to the register; shortcuts are ignored while typing in a field', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/', { waitUntil: 'networkidle' });
  await focusPage(page);
  await page.keyboard.press('g');
  await page.keyboard.press('r');
  await expect(page).toHaveURL(/\/submittals(\?|$)/);
  await expect(page.getByTestId('register-total')).toBeVisible({ timeout: 30_000 });

  // Typed into the search field, "g p" is text, not a jump to Progress.
  const search = page.getByRole('searchbox').or(page.getByLabel('Search', { exact: true })).first();
  await search.click();
  await page.keyboard.press('g');
  await page.keyboard.press('p');
  await expect(search).toHaveValue('gp');
  await expect(page).not.toHaveURL(/\/progress/);
});

test.describe('Rows to review: keyboard triage with undo (synthetic Shop Drawing log holds 3 rows)', () => {
  test('a accepts the focused row; Undo in the toast puts it back', async ({ page }) => {
    await loginAs(page, 'admin');
    await uploadLog(page, sdSyntheticFile());
    await page.goto('/import/review', { waitUntil: 'networkidle' });
    // Group header rows (a th, no checkbox) sit between the rows: count the rows that can be selected.
    const rows = page
      .getByRole('table', { name: 'Rows held for review' })
      .getByRole('row')
      .filter({ has: page.getByRole('checkbox', { name: /^Select row / }) });
    // The seeded demo files already hold review rows: the queue has at least the uploaded file's rows.
    const ours = rows.filter({ has: page.getByRole('link', { name: 'SYN1', exact: true }) });
    await expect(ours).toHaveCount(SD_EXPECTED_REVIEW, { timeout: 30_000 });
    const total = await rows.count();
    await focusPage(page);
    // j puts the cursor on the first row (aria-current), a accepts it: it leaves the queue at once (deferred commit).
    await page.keyboard.press('j');
    await expect(rows.first()).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('a');
    await expect(rows).toHaveCount(total - 1);
    const toast = page.getByRole('status').filter({ hasText: /Accepted / });
    await expect(toast).toBeVisible();
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(rows).toHaveCount(total);
    await expect(page.getByRole('radio', { name: `To review (${total})` })).toBeVisible();
    // Undo kept the decision from being sent: after a reload (the mock store) the row is still waiting.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(rows).toHaveCount(total, { timeout: 30_000 });
  });
});

test('deleting a project is armed only by typing its Project Code', async ({ page }) => {
  await loginAs(page, 'admin');
  await openProjectSettings(page, 'i150');
  await page.getByRole('button', { name: 'Delete project', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete project i150?' });
  await expect(dialog).toBeVisible();
  // D46: issues and lessons are company-wide, never removed with a project: the preview does not list them.
  const removed = dialog.getByRole('list', { name: 'What will be removed' });
  await expect(removed.getByRole('listitem').filter({ hasText: /closed month reports?$/ })).toHaveCount(1, { timeout: 30_000 });
  await expect(removed.getByRole('listitem').filter({ hasText: /issue|lesson/i })).toHaveCount(0);
  const armed = dialog.getByRole('button', { name: 'Delete i150' });
  const unarmed = dialog.getByRole('button', { name: 'Type i150 to delete' });
  await expect(unarmed).toBeDisabled();
  const field = dialog.getByLabel('Type i150 to confirm');
  await field.fill('i15');
  await expect(unarmed).toBeDisabled();
  await field.fill('i151');
  await expect(unarmed).toBeDisabled();
  await field.fill('i150');
  await expect(armed).toBeEnabled({ timeout: 30_000 });
  await armed.click();
  await expect(page.getByText('Project i150 deleted')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/projects$/);
});

test('Progress: picking a month on the axis selects it and the month below follows', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/progress', { waitUntil: 'networkidle' });
  // The seed closes August and September 2026 for Tower Residences only (ADR-0010).
  await selectProject(page, 'Tower Residences');
  const axis = page.getByRole('radiogroup', { name: 'Pick a month' });
  await expect(axis).toBeVisible({ timeout: 30_000 });
  // Opens on the live month with its live table.
  await expect(axis.getByRole('radio', { name: /^October 2026: live/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('table', { name: 'Monthly progress, last 12 months' })).toBeVisible();

  const september = axis.getByRole('radio', { name: /^September 2026: closed, version \d+/ });
  await september.click();
  await expect(september).toHaveAttribute('aria-checked', 'true');
  await expect(axis.getByRole('radio', { name: /^October 2026: live/ })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: /^September 2026 .*, choose a month$/ })).toBeVisible();
  const detail = page.getByRole('region', { name: 'September 2026', exact: true });
  await expect(detail.getByRole('table', { name: 'Counts of the closed month' })).toBeVisible({ timeout: 30_000 });
  await expect(september.locator('[data-seal]')).toHaveCount(1);

  // Arrow keys move the selection along the axis (one radio group).
  await page.keyboard.press('ArrowLeft');
  const august = axis.getByRole('radio', { name: /^August 2026: closed/ });
  await expect(august).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('region', { name: 'August 2026', exact: true })).toBeVisible();
});

test('Lessons: a lesson opens in place (no drawer), the others dim, and Esc closes it', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/lessons', { waitUntil: 'networkidle' });
  const toggle = page.getByRole('list', { name: 'Lessons' }).locator('button[data-lesson-toggle]').first();
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  const title = await lessonTitleOf(toggle);
  expect(title.length).toBeGreaterThan(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // Closed, the lesson's region is hidden (aria-hidden, inert).
  const row = page.getByRole('region', { name: title, exact: true });
  await expect(row).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row).toBeVisible();
  await expect(row).toContainText('Recommendation');
  // A viewer only reads: no Edit / Delete in the open lesson (writers and their own drafts: lessons.spec.ts).
  await expect(row.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toHaveCount(0);
});
