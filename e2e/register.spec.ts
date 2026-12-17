import type { Locator, Page } from '@playwright/test';
import { chooseOption, expect, logRadio, expectRegisterTotal, expectTableLoaded, loginAs, openFilters, openRow, test, selectProject } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

/** The Project select of the register toolbar ("All projects" first, value ""). */
const projectSelect = (page: Page): Locator => page.getByRole('main').getByRole('combobox', { name: 'Project', exact: true });
const projectColumn = (page: Page): Locator => page.getByRole('columnheader', { name: 'Project', exact: true });

test.describe('register on the seeded demo projects', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'engineer');
    await page.goto('/submittals');
    await expectTableLoaded(page);
  });

  test('switching project and log type changes the rows; the URL keeps the state', async ({ page }) => {
    const first = page.getByRole('row').nth(1);
    const before = await first.innerText();
    // Tower Residences has all three logs (seed), so every option of the Log switch is there.
    await selectProject(page, 'Tower Residences');
    await expect(page).toHaveURL(/[?&]project=[^&]+/);
    await expect(first).not.toHaveText(before);

    await logRadio(page, 'Materials').click();
    await expect(logRadio(page, 'Materials')).toHaveAttribute('aria-checked', 'true');
    await expect(page).toHaveURL(/log(Type)?=MS/i);
    // The project may have no Material log: then the register shows its empty state instead of rows.
    await expect(page.getByTestId('register-total')).toHaveText(/^[\d,]+ submittals?$/);
    await page.reload();
    await expect(logRadio(page, 'Materials')).toHaveAttribute('aria-checked', 'true');
  });

  test('first load shows every project on All projects with a Project column; choosing one narrows it (D49)', async ({ page }) => {
    // No project is picked by the app: All projects is first and chosen, the URL has no ?project=, rows came without a reload.
    const select = projectSelect(page);
    await expect(select).toHaveAttribute('data-value', '');
    await expect(select).toHaveValue('All projects');
    expect(page.url()).not.toMatch(/[?&]project=/);
    await expect(projectColumn(page)).toBeVisible();
    // Each row names its project by code (the code tag in the first column).
    const codes = page.locator('tbody').getByRole('row').locator('.ui-code-tag');
    await expect(codes.first()).toHaveText(/^i\d+$/);
    await expect(page.getByTestId('register-total')).toHaveText(/^[\d,]+ submittals?$/);
    const allTotal = await page.getByTestId('register-total').innerText();

    await selectProject(page, 'Tower Residences');
    await expect(page).toHaveURL(/[?&]project=[^&]+/);
    await expect(select).not.toHaveAttribute('data-value', '');
    await expect(projectColumn(page)).toHaveCount(0);
    await expectTableLoaded(page);
    await expect(page.getByTestId('register-total')).not.toHaveText(allTotal);
    // A reload keeps the chosen project (the URL is the state).
    await page.reload();
    await expectTableLoaded(page);
    await expect(projectColumn(page)).toHaveCount(0);
    await expect(projectSelect(page)).not.toHaveAttribute('data-value', '');

    // Back to All projects: ?project= goes and the Project column returns.
    await selectProject(page, 'All projects');
    await expect(page).not.toHaveURL(/[?&]project=/);
    await expect(projectColumn(page)).toBeVisible();
    await expect(page.getByTestId('register-total')).toHaveText(allTotal);
  });

  // D58 replaces D49's "choose a project first": Export to Excel works under All projects too (go-live.spec.ts covers the file).
  test('Export to Excel is available under All projects and for one project (D58)', async ({ page }) => {
    const exportButton = page.getByRole('button', { name: 'Export to Excel' });
    await expect(projectSelect(page)).toHaveAttribute('data-value', '');
    await expect(exportButton).toBeEnabled();
    await expect(exportButton).not.toHaveAttribute('aria-disabled', 'true');
    await selectProject(page, 'Tower Residences');
    await expect(exportButton).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('the Log switch has Shop Drawings, Materials and As Built only, Shop Drawings by default (D40)', async ({ page }) => {
    const log = page.getByRole('radiogroup', { name: 'Log' });
    // A project offers only the logs it has: Palm Court (seed) has a Material log only, so it opens on Materials, stated as
    // text with no switch (D53).
    await selectProject(page, 'Palm Court');
    await expect(page.getByRole('group', { name: 'Log' })).toContainText('Materials');
    await expect(log).toHaveCount(0);
    // Tower Residences has all three logs.
    await selectProject(page, 'Tower Residences');
    await expect(log.getByRole('radio')).toHaveText(['Shop Drawings', 'Materials', 'As Built']);
    await logRadio(page, 'Shop Drawings').click();
    await expect(logRadio(page, 'Shop Drawings')).toHaveAttribute('aria-checked', 'true');
    await expect(log.getByRole('radio', { name: /both/i })).toHaveCount(0);
    // Shop Drawings is the default: it is left out of the URL.
    expect(page.url()).not.toMatch(/logType=/);
    // No SD / MS tag before the Ref any more: the whole page is one log.
    await expect(page.locator('tbody').getByText(/^(SD|MS|AB)$/)).toHaveCount(0);
    // Clear filters keeps the log.
    await logRadio(page, 'As Built').click();
    await expect(page).toHaveURL(/logType=AB/);
    await page.getByLabel('Search', { exact: true }).fill('zzz-no-such-reference');
    await expectRegisterTotal(page, 0);
    await page.getByRole('list', { name: 'Active filters' }).getByRole('button', { name: 'Clear filters' }).click();
    await expect(logRadio(page, 'As Built')).toHaveAttribute('aria-checked', 'true');
  });

  test('the chosen log is visibly highlighted: one thumb under the checked option, no stray box (D45)', async ({ page }) => {
    const log = page.getByRole('radiogroup', { name: 'Log' });
    await selectProject(page, 'Tower Residences');
    await expect(log.getByRole('radio')).toHaveText(['Shop Drawings', 'Materials', 'As Built']);
    // Shop Drawings is chosen by default when the project has it.
    await expect(logRadio(page, 'Shop Drawings')).toHaveAttribute('aria-checked', 'true');
    // The track holds the radios and exactly one decorative element: the thumb (the stray square was a second box).
    const thumb = log.locator('.ui-segment-thumb');
    await expect(thumb).toHaveCount(1);
    await expect(log.locator(':scope > :not([role="radio"])')).toHaveCount(1);
    for (const name of ['Shop Drawings', 'Materials', 'As Built'] as const) {
      const radio = logRadio(page, name);
      await radio.click();
      await expect(radio).toHaveAttribute('aria-checked', 'true');
      await expect(log.getByRole('radio', { checked: true })).toHaveCount(1);
      // The thumb covers the checked option (its width, at its place), never a 36 px tile beside it.
      await expect(async () => {
        const [t, r] = await Promise.all([thumb.boundingBox(), radio.boundingBox()]);
        expect(t).not.toBeNull();
        expect(r).not.toBeNull();
        if (!t || !r) return;
        expect(t.width).toBeGreaterThan(40);
        expect(Math.abs(t.width - r.width)).toBeLessThanOrEqual(6);
        expect(Math.abs(t.x - r.x)).toBeLessThanOrEqual(6);
        expect(await thumb.evaluate((el) => getComputedStyle(el).opacity)).not.toBe('0');
      }).toPass({ timeout: 10_000 });
    }
  });

  test('status filter and search narrow the table; clearing restores it', async ({ page }) => {
    await expect(page.getByTestId('register-total')).toHaveText(/^[\d,]+ submittals?$/, { timeout: 10_000 });
    const total = await page.getByTestId('register-total').innerText();
    await page.getByLabel('Search', { exact: true }).fill('zzz-no-such-reference');
    await expectRegisterTotal(page, 0);
    // v4: the empty state has its own "Clear filters" too; use the one at the end of the Active filters chips.
    await page.getByRole('list', { name: 'Active filters' }).getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByTestId('register-total')).toHaveText(total);

    await openFilters(page);
    await chooseOption(page.getByLabel('Status', { exact: true }), 'A');
    await expect(page.getByTestId('register-total')).not.toHaveText(total);
  });

  test('the drawer shows the revision history and takes an app-only comment', async ({ page }) => {
    const drawer = await openRow(page, /.+/);
    await expect(drawer.getByRole('region', { name: 'Revision history' }).or(drawer.getByText('Revisions'))).toBeVisible();
    // v4 (§14.3): the header shows "Rev 0 · Latest" as a tag instead of the "Revision 0" subtitle.
    await expect(drawer.getByText(/\bRev(ision)?\s*0\b/).first()).toBeVisible();

    const text = 'Checked on site by the e2e suite';
    await drawer.getByRole('tab', { name: 'Comments' }).click();
    await drawer.getByRole('textbox', { name: 'Comment' }).fill(text);
    await drawer.getByRole('button', { name: /add comment|post|send/i }).click();
    await expect(drawer.getByText(text)).toBeVisible();
    // The comment is kept: it is listed again when the drawer is reopened.
    await page.keyboard.press('Escape');
    // The drawer slides closed (about 0.4 s); reopen only once it has gone.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await openRow(page, /.+/);
    await page.getByRole('dialog').getByRole('tab', { name: 'Comments' }).click();
    await expect(page.getByRole('dialog').getByText(text)).toBeVisible();
  });
});

/** Records each showPicker() call (by the field's label) instead of opening the native calendar, which tests cannot see. */
function spyOnShowPicker(): void {
  const w = window as unknown as { pickerOpened: string[] };
  w.pickerOpened = [];
  HTMLInputElement.prototype.showPicker = function showPicker(this: HTMLInputElement): void {
    w.pickerOpened.push(this.labels?.[0]?.textContent?.trim() ?? this.type);
  };
}
const pickerOpened = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pickerOpened: string[] }).pickerOpened);

test('a date field opens the calendar on a click anywhere in it and has a 44 px Open calendar button (D51)', async ({ page }) => {
  await page.addInitScript(spyOnShowPicker);
  await loginAs(page, 'engineer');
  // The dashboard keeps the dates in its row; on a laptop the register has them behind Filters (the search needs the room).
  await page.goto('/');
  await page.getByRole('button', { name: /^Date submitted: / }).click();
  const range = page.getByRole('group', { name: 'Date submitted' });
  await expect(range).toBeVisible();

  // A click in the field (not only on the dd/mm/yyyy segment) focuses it and opens the calendar.
  const from = range.getByLabel('Submitted from');
  const box = await from.boundingBox();
  expect(box).not.toBeNull();
  await from.click({ position: { x: Math.max(4, (box?.width ?? 120) - 56), y: (box?.height ?? 40) / 2 } });
  await expect(from).toBeFocused();
  await expect.poll(() => pickerOpened(page)).toEqual(['Submitted from']);

  // Each field has its own calendar button, 44 px, that opens that field's calendar and puts the focus in it.
  const buttons = range.getByRole('button', { name: 'Open calendar' });
  await expect(buttons).toHaveCount(2);
  const toButton = buttons.nth(1);
  const target = await toButton.boundingBox();
  expect(target?.width ?? 0).toBeGreaterThanOrEqual(43.5);
  expect(target?.height ?? 0).toBeGreaterThanOrEqual(43.5);
  await toButton.click();
  await expect(range.getByLabel('Submitted to')).toBeFocused();
  await expect.poll(() => pickerOpened(page)).toEqual(['Submitted from', 'Submitted to']);

  // Typing still works: the field takes a date and the page filters by it.
  await from.fill('2026-09-01');
  await expect(page).toHaveURL(/2026-09-01/);
});

test('on a laptop the register has its dates behind Filters, and they filter the rows', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/submittals');
  await expectTableLoaded(page);
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('group', { name: 'Date submitted' }).getByLabel('Submitted from').fill('2026-09-01');
  await expect(page).toHaveURL(/2026-09-01/);
  await expectTableLoaded(page);
});
