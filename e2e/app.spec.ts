import { readFile } from 'node:fs/promises';
import { settle } from './axe';
import {
  CHOSEN_PASSWORD, admin, createUser, expect, expectRegisterTotal, firstAdmin, firstSignIn, kpiTile, openFirstRow, projectIdOf, signIn, signOut, submitLogin, test, uploadLog, viewer, manager,
} from './helpers';
import { MATERIALS, SHOP_DRAWINGS, countOfPattern, percentPattern, readExportSheets } from './workbooks';

/**
 * The main path through the real app, in order: each step builds on the one before (one empty database per run,
 * `pnpm test:e2e`). The details of every screen are in the unit tests, the rules in packages/domain.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1200 } });


test('without a session every page leads to sign-in, and a wrong password is refused', async ({ page }) => {
  await page.goto('/submittals');
  await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
  await submitLogin(page, { email: firstAdmin().email, password: 'not-the-password' });
  await expect(page.getByRole('alert').filter({ hasText: /.+/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('the first administrator must choose a new password, which then signs in', async ({ page }) => {
  await firstSignIn(page, firstAdmin(), CHOSEN_PASSWORD);
  await page.goto('/');
  await signOut(page);
  await signIn(page, admin());
});

for (const [title, log] of [['Material', MATERIALS], ['Shop Drawing', SHOP_DRAWINGS]] as const) {
  test(`a ${title} log is uploaded in one step and creates its project`, async ({ page }) => {
    await signIn(page, admin());
    await uploadLog(page, log.file());
    await page.goto(`/projects/${log.code}/settings`);
    // Headed by the name from the file, with the Project Code (C4) under it.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(log.name, { timeout: 30_000 });
    await expect(page.getByRole('main').getByText(log.code, { exact: true }).first()).toBeVisible();
    // An administrator's upload creates the project live at once (D70).
    await expect(page.getByRole('main').getByText('Active', { exact: true }).first()).toBeVisible();
  });
}

for (const log of [MATERIALS, SHOP_DRAWINGS]) {
  test(`the ${log.logType} dashboard shows every figure of the fixture`, async ({ page }) => {
    const { kpis, rateBases } = log.expected;
    await signIn(page, admin());
    await page.goto(`/projects/${log.code}?logType=${log.logType}`);
    await expect(kpiTile(page, 'total')).toContainText(String(kpis.total), { timeout: 30_000 });
    await expect(kpiTile(page, 'approved')).toContainText(percentPattern(kpis.approvalRate));
    const counts = [
      ['approved', kpis.approved, rateBases.total],
      ['under-review', kpis.underReview, rateBases.total],
      ['revise-rejected', kpis.reviseOrRejected, rateBases.total],
      // Overdue counts against the rows with the consultant, late vs plan against the rows not submitted (docs/05 10.9).
      ['overdue', kpis.overdue, rateBases.withConsultant],
      ['late-vs-plan', kpis.lateVsPlan, rateBases.notSubmitted],
    ] as const;
    for (const [tile, count, base] of counts) await expect(kpiTile(page, tile), tile).toContainText(countOfPattern(count, base));
  });
}

test('a figure opens its rows in the register; a row opens its details; the register exports', async ({ page }) => {
  const { kpis } = MATERIALS.expected;
  await signIn(page, admin());
  await page.goto(`/projects/${MATERIALS.code}?logType=MS`);
  await kpiTile(page, 'approved').getByRole('button', { name: /^Approved\b/ }).click();
  await expect(page).toHaveURL(/\/submittals\?/);
  await expectRegisterTotal(page, kpis.approved);
  await page.getByRole('button', { name: 'Export to Excel' }).click();
  const exportDialog = page.getByRole('dialog', { name: 'Export to Excel' });
  const [file] = await Promise.all([page.waitForEvent('download'), exportDialog.getByRole('button', { name: 'Export', exact: true }).click()]);
  expect(file.suggestedFilename()).toBe(`${MATERIALS.code}-MS-all.xlsx`);
  // The file is a real workbook with the rows of the register in view: the Approved figure's rows.
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(0, 2).toString('latin1'), 'xlsx (zip) signature').toBe('PK');
  const sheets = (await readExportSheets(new Uint8Array(bytes))).filter((sheet) => sheet.header.length > 0);
  expect(sheets.map((sheet) => sheet.rows.length)).toEqual([kpis.approved]);
  await openFirstRow(page);
});

test('the Technical Manager corrects a value with a reason', async ({ page }) => {
  await signIn(page, admin());
  const temporary = await createUser(page, { name: 'Tariq Manager', email: manager.email, role: 'Technical Manager', project: MATERIALS.code });
  await page.context().clearCookies();
  await firstSignIn(page, { email: manager.email, password: temporary }, manager.password);
  await page.goto('/submittals?logType=MS');
  const drawer = await openFirstRow(page);
  await drawer.getByRole('button', { name: /^Correct field: Remarks/ }).click();
  const form = page.getByRole('dialog', { name: 'Correct field' });
  await form.getByLabel('New value').fill('Checked on site');
  await form.getByLabel('Reason').fill('The remark belonged to another submittal.');
  await form.getByRole('button', { name: 'Save correction' }).click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText('Corrected in app').first()).toBeVisible({ timeout: 30_000 });
});

test('an ended month is closed on Month-end and its report can be opened', async ({ page }) => {
  await signIn(page, admin());
  await page.goto(`/month-end?project=${await projectIdOf(page, MATERIALS.code)}&month=2026-09`);
  await expect(page.getByRole('table', { name: 'Figures of the month by log' })).toBeVisible({ timeout: 30_000 });
  const note = 'Samples were late; a second supplier was approved.';
  await page.getByLabel('Technical issues and how they were solved').fill(note);
  await page.getByRole('button', { name: 'Confirm and close September 2026' }).click();
  await expect(page.getByText(/September 2026 is closed$/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Open the report' }).click();
  await expect(page.getByText(note)).toBeVisible({ timeout: 30_000 });
});

test('a viewer sees only the projects given to them and cannot import or manage', async ({ page }) => {
  await signIn(page, admin());
  const temporary = await createUser(page, { name: 'Vera Viewer', email: viewer.email, role: 'Viewer', project: MATERIALS.code });
  await page.context().clearCookies();
  await firstSignIn(page, { email: viewer.email, password: temporary }, viewer.password);
  const me = (await (await page.request.get('/api/me')).json()) as { role: string; projectIds: unknown[] };
  expect(me).toMatchObject({ role: 'VIEWER' });
  expect(me.projectIds).toHaveLength(1);
  await page.goto('/import');
  // A count of 0 passes on a page still loading: wait until it has settled and shows what a viewer may see.
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await settle(page);
  await expect(page.locator('#status-title')).toHaveCount(0);
  await expect(page.getByTestId('no-access')).toContainText('Nothing to do here for you');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload Excel' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
  await page.goto('/submittals?logType=MS');
  await expectRegisterTotal(page, MATERIALS.expected.kpis.total);
  await page.goto(`/projects/${SHOP_DRAWINGS.code}`);
  await expect(page.getByText('Project not found').first()).toBeVisible({ timeout: 30_000 });
});
