import { escapeRegExp, expect, expectTableLoaded, loginAs, openRow, openUploadPanel, projectIdOf, test } from './helpers';
import { SD_EXPECTED, sdSyntheticFile } from './workbooks';

/**
 * v4 craft (docs/design/v2-direction.md §14, D36–D38): happy paths of the new signature interactions.
 * Motion is reduced: the final state is asserted, never the animation.
 */
test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });

/** Seeded i128 Material log: iXXX-MS-STR-0007 has Rev 0, 1 and 2 (latest), so the register row carries a stack tag. */
const MULTI_REV_REF = 'iXXX-MS-STR-0007';

test('"How is this counted?" explains Approved in plain words, closes on Esc and opens those rows in the register', async ({ page }) => {
  await loginAs(page, 'engineer');
  // The project dashboard: the portfolio without a selected project has no register to open.
  await page.goto('/projects/i128', { waitUntil: 'networkidle' });
  const help = page.getByTestId('kpi-approved').getByRole('button', { name: 'How is Approved counted?' });
  await expect(help).toBeVisible({ timeout: 30_000 });
  await help.click();
  await expect(help).toHaveAttribute('aria-expanded', 'true');
  const popover = page.getByRole('dialog', { name: 'How is this counted?' });
  await expect(popover).toBeVisible();
  await expect(popover).toContainText(/Approved\s*=\s*A\s*\+\s*B, out of all latest revisions/);
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(help).toBeFocused();

  await help.click();
  await popover.getByRole('button', { name: 'Open these in the register' }).click();
  await expect(page).toHaveURL(/\/submittals\?/);
  expect(decodeURIComponent(page.url())).toMatch(/status=A,B/);
});

test('the status lens pins A · B from the ledger as a filter chip; removing the chip unpins it', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/projects/i128', { waitUntil: 'networkidle' });
  const lens = page.getByTestId('kpi-approved').getByRole('button', { name: 'A B, highlight on this page' });
  await expect(lens).toBeVisible({ timeout: 30_000 });
  await lens.click();
  await expect(lens).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('kpi-approved')).toHaveAttribute('data-lens', 'in');
  await expect(page.getByTestId('kpi-revise-rejected')).toHaveAttribute('data-lens', 'out');
  const chip = page.getByRole('button', { name: 'Remove filter Status: A · B' });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(lens).toHaveAttribute('aria-pressed', 'false');
});

test.describe('register revisions (seeded Tower Residences Material log)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'engineer');
    const id = await projectIdOf(page, 'Tower Residences');
    await page.goto(`/submittals?project=${id}&logType=MS&q=STR-00`);
    await expectTableLoaded(page);
  });

  test('the stack tag expands the row into a revision ribbon with every revision, latest marked', async ({ page }) => {
    const row = page.locator('tbody').getByRole('row').filter({ hasText: MULTI_REV_REF }).first();
    // The "R2" stack tag is a button of its own: pressing it never opens the drawer.
    const tag = row.getByRole('button', { name: new RegExp(`show revisions of ${escapeRegExp(MULTI_REV_REF)}$`) });
    await expect(tag).toHaveAttribute('aria-expanded', 'false');
    await tag.click();
    await expect(tag).toHaveAttribute('aria-expanded', 'true');
    // A11Y-D1: the <tr> carries no aria-expanded (only valid in a treegrid); the stack tag button does.
    await expect(row).not.toHaveAttribute('aria-expanded');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const ribbon = page.getByRole('region', { name: `Revisions of ${MULTI_REV_REF}` }).getByRole('list', { name: `Revisions of ${MULTI_REV_REF}` });
    await expect(ribbon).toBeVisible();
    await expect(ribbon.getByRole('listitem')).toHaveCount(3);
    await expect(ribbon.getByRole('button', { name: /^R2 .*: revision 2, .*, latest$/ })).toBeVisible();
    await expect(ribbon.getByRole('button', { name: /^R0 .*: revision 0, / })).toBeVisible();
    await tag.click();
    await expect(tag).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('region', { name: `Revisions of ${MULTI_REV_REF}` })).toHaveCount(0);
  });

  test('the drawer Revisions tab lists every revision; ↑/↓ and the header arrows move to the previous / next submittal', async ({ page }) => {
    const drawer = await openRow(page, MULTI_REV_REF);
    const title = drawer.getByRole('heading', { level: 2, name: MULTI_REV_REF });
    await expect(title).toBeVisible();
    await expect(drawer.getByText('Rev 2 · Latest')).toBeVisible();
    await drawer.getByRole('tab', { name: 'Revisions' }).click();
    const history = drawer.getByRole('region', { name: 'Revision history' });
    for (const rev of [0, 1, 2]) await expect(history.getByRole('button', { name: new RegExp(`Revision ${rev}\\b`) })).toBeVisible();

    // Keys count inside the drawer but not on a tab (the tabs use the arrows themselves): focus a header arrow first.
    const previous = drawer.getByRole('button', { name: 'Previous submittal' });
    const next = drawer.getByRole('button', { name: 'Next submittal' });
    await next.focus();
    await page.keyboard.press('ArrowDown');
    await expect(title).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await previous.focus();
    await page.keyboard.press('ArrowUp');
    await expect(title).toBeVisible();
    await page.keyboard.press(']');
    await expect(title).toHaveCount(0);
    await page.keyboard.press('[');
    await expect(title).toBeVisible();
    // The same through the header buttons.
    await next.click();
    await expect(title).toHaveCount(0);
    await previous.click();
    await expect(title).toBeVisible();
  });
});

test.describe('upload live scan (motion on: under reduced motion the scan resolves at once)', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the scan lists the importer stages, resolves them and hands over to the manifest', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/import', { waitUntil: 'networkidle' });
    const dialog = await openUploadPanel(page);
    await dialog.locator('input[type="file"]').setInputFiles(sdSyntheticFile());
    const scan = dialog.getByRole('region', { name: 'Reading the file' });
    const importButton = dialog.getByRole('button', { name: `Import ${SD_EXPECTED.rowsImported} submittals` });
    // The scan shows while the importer reads (5 stages); on a fast machine it may already have handed over.
    await expect(scan.or(importButton)).toBeVisible({ timeout: 60_000 });
    // Then the manifest replaces the scan: Import button with the number of submittals the file adds.
    await expect(importButton).toBeVisible({ timeout: 60_000 });
    await expect(scan).toHaveCount(0);
    await expect(dialog.getByRole('definition').filter({ hasText: 'SYN1' }).first()).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });
});
