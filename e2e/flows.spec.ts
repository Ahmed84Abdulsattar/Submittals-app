import { settle } from './axe';
import { apiWrite, expectRoleRefused, importOldFormat, openSubmittalId, tabTo } from './flow-steps';
import {
  admin, chooseOption, chooseUpload, createUser, expect, expectRegisterTotal, firstSignIn, manager, openFirstRow, projectIdOf, signIn, tableLoaded, test, uploadLog,
} from './helpers';
import { MATERIALS, MATERIALS_NAME, materialsLog, oldFormatMaterials, placeholderLog } from './workbooks';

/**
 * The flows after the main path (app.spec.ts runs first, as the `flow` project this one depends on, and leaves its
 * projects, accounts and the closed September): revisions, the correction conflict, the switch from an old-format log,
 * re-closing a month, a refused file, issues, what each role may not do, and a keyboard-only pass. Each flow builds only
 * on that data, never on another flow here (checked flow by flow), so they are not serial: one failure skips no other.
 */
test.setTimeout(180_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1200 } });

/** A Material submittal with three revisions (rev 0 C, rev 1 C, rev 2 B) and one with a single revision (B). */
const RESUBMITTED = 'iXXX-MS-STR-0007';
const SINGLE = 'iXXX-MS-STR-0011';
const engineer = { email: 'eli@innovogroup.com', password: 'Amber-Meadow-2026#' };

const registerOf = (ref: string) => `/submittals?logType=MS&q=${encodeURIComponent(ref)}`;

test('a file with the template placeholder code is refused with the reason and what to do', async ({ page }) => {
  await signIn(page, admin());
  const dialog = await chooseUpload(page, placeholderLog());
  const card = dialog.getByRole('alert', { name: 'This file cannot be imported' });
  await expect(card).toContainText('iXXX', { timeout: 60_000 });
  await expect(card).toContainText('Set the Project Code in cell C4 and upload again.');
  await expect(dialog.getByRole('button', { name: /^Import/ })).toHaveCount(0);
});

test('a resubmitted Ref. No. shows every revision: the latest counts, the older ones are superseded', async ({ page }) => {
  await signIn(page, admin());
  await page.goto(registerOf(RESUBMITTED));
  await expectRegisterTotal(page, 1);
  const drawer = await openFirstRow(page);
  await expect(drawer.getByRole('heading').first()).toHaveText(RESUBMITTED);
  await drawer.getByRole('tab', { name: 'Revisions' }).click();
  const history = drawer.getByRole('region', { name: 'Revision history' });
  await expect(history.getByText('S Superseded')).toHaveCount(2, { timeout: 30_000 });
  await history.getByRole('button', { name: /Revision 0/ }).click();
  await expect(drawer).toContainText('Rev 0 · Superseded', { timeout: 30_000 });
});

test('Excel changes a corrected field: the Technical Manager decides the conflict', async ({ page }) => {
  await signIn(page, manager);
  const projectId = await projectIdOf(page, MATERIALS.code);
  await page.goto(registerOf(SINGLE));
  const drawer = await openFirstRow(page);
  await drawer.getByRole('button', { name: /^Correct field: Remarks/ }).click();
  const form = page.getByRole('dialog', { name: 'Correct field' });
  await form.getByLabel('New value').fill('Sample approved on site');
  await form.getByLabel('Reason').fill('The site team confirmed the sample.');
  await form.getByRole('button', { name: 'Save correction' }).click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });

  await page.context().clearCookies();
  await signIn(page, admin());
  const change = { ref: SINGLE, field: 'remarks', value: 'Changed in Excel' } as const;
  await uploadLog(page, materialsLog(MATERIALS.code, MATERIALS.file().name, { name: MATERIALS_NAME, change }));

  await page.context().clearCookies();
  await signIn(page, manager);
  await page.goto(`/submittals/corrections?project=${projectId}&logType=MS`);
  const table = page.getByRole('table', { name: 'Open correction conflicts' });
  await expect(table).toContainText('Changed in Excel', { timeout: 30_000 });
  await table.getByRole('button', { name: `Keep correction: Remarks on ${SINGLE}` }).click();
  const decide = page.getByRole('dialog', { name: 'Keep the correction' });
  await decide.getByLabel(/Note/).fill('The site team confirmed it again.');
  await decide.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('No open conflicts')).toBeVisible({ timeout: 30_000 });
});

test('an issue is raised and linked to a submittal, and the link opens it in the register', async ({ page }) => {
  const title = 'Curtain samples held at customs';
  await signIn(page, admin());
  await page.goto('/issues');
  await page.getByRole('button', { name: 'New issue' }).click();
  const create = page.getByRole('dialog');
  await create.getByLabel(/Title/).fill(title);
  await create.getByRole('button', { name: 'Create issue' }).click();
  await expect(create).toHaveCount(0, { timeout: 30_000 });
  await page.getByText(title).first().click();
  const issue = page.getByRole('dialog');
  await issue.getByRole('button', { name: 'Find a submittal' }).click();
  const project = issue.getByRole('combobox', { name: 'Project', exact: true });
  await project.click();
  await page.getByRole('listbox').getByRole('option', { name: new RegExp(`^${MATERIALS.code} · `) }).click();
  await chooseOption(issue.getByRole('combobox', { name: 'Log' }), 'Materials');
  await issue.getByRole('searchbox', { name: 'Find a submittal' }).fill('STR-0011');
  await issue.getByRole('button', { name: `Add ${SINGLE}` }).click({ timeout: 30_000 });
  const saved = page.waitForResponse((r) => r.url().includes('/api/issues/') && r.request().method() !== 'GET');
  await issue.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).ok()).toBe(true);
  // Read back from the server: the link was saved, not only shown in the open form.
  await page.reload();
  await expect(page.getByText('Affects 1 submittal').first()).toBeVisible({ timeout: 30_000 });
  await page.getByText(title).first().click();
  await page.getByRole('dialog').getByRole('link', { name: `Open ${SINGLE} in the register` }).click();
  await expect(page).toHaveURL(/\/submittals\?.*open=/, { timeout: 30_000 });
  await expect(page.getByRole('dialog').getByRole('heading').first()).toHaveText(SINGLE, { timeout: 30_000 });
});

test('the first current-template file after an old-format log is held until an administrator confirms it', async ({ page }) => {
  const code = 'e2e-switch';
  const fileName = `${code}-material-log.xlsx`;
  await signIn(page, admin());
  const projectId = await importOldFormat(page, oldFormatMaterials('old-material-log.xlsx'), { code, name: 'Switch project' });
  const dialog = await chooseUpload(page, materialsLog(code, fileName, { name: 'Switch project' }));
  await dialog.getByRole('button', { name: /^Import \d+ submittals?$/ }).click({ timeout: 60_000 });
  await expect(dialog.getByText('File read, not used yet')).toBeVisible({ timeout: 60_000 });

  await page.goto(`/projects/${code}?logType=MS`);
  // Until it is confirmed the old-format figures stay: 2 submittals (P-1 rev 1 and P-2).
  await expect(page.getByTestId('kpi-total-value')).toHaveText('2', { timeout: 30_000 });
  await page.goto('/import');
  await page.getByRole('button', { name: `Confirm ${fileName}` }).click({ timeout: 30_000 });
  const confirm = page.getByRole('dialog', { name: 'Use this file?' });
  await expect(confirm).toContainText('stay as history and no longer count');
  await confirm.getByRole('button', { name: 'Confirm and use this file' }).click();
  await expect(confirm).toHaveCount(0, { timeout: 30_000 });
  await page.goto(`/submittals?project=${projectId}&logType=MS`);
  await expectRegisterTotal(page, MATERIALS.expected.kpis.total);
});

test('a closed month is re-closed with a reason and its first version still opens', async ({ page }) => {
  const reason = 'The consultant returned two files late.';
  await signIn(page, admin());
  const projectId = await projectIdOf(page, MATERIALS.code);
  await page.goto(`/progress?project=${projectId}&logType=MS`);
  // The months and their Close / Re-close actions are in the month picker.
  await page.getByRole('button', { name: /choose a month$/ }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Re-close September 2026' }).click({ timeout: 30_000 });
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Reason/).fill(reason);
  await dialog.getByRole('button', { name: 'Re-close month' }).click();
  await expect(page.getByText('September 2026 re-closed')).toBeVisible({ timeout: 30_000 });
  await page.goto(`/progress?project=${projectId}&logType=MS&month=2026-09`);
  const versions = page.getByRole('table', { name: 'Versions of this month-end report' });
  await expect(versions).toContainText(reason, { timeout: 30_000 });
  await versions.getByRole('button', { name: 'v1, view version 1' }).click();
  await expect(page.getByText('You are viewing version 1. The latest version is 2.')).toBeVisible({ timeout: 30_000 });
});

test('an engineer cannot correct and a Technical Manager cannot close a month, in the page and at the API', async ({ page }) => {
  await signIn(page, admin());
  const temporary = await createUser(page, { name: 'Eli Engineer', email: engineer.email, role: 'Engineer', project: MATERIALS.code });
  const projectId = await projectIdOf(page, MATERIALS.code);
  await page.context().clearCookies();
  await firstSignIn(page, { email: engineer.email, password: temporary }, engineer.password);
  await page.goto(registerOf(SINGLE));
  const drawer = await openFirstRow(page);
  await expect(drawer.getByRole('tab', { name: 'Details' })).toBeVisible();
  await settle(page);
  await expect(drawer.getByRole('button', { name: /^Correct field/ })).toHaveCount(0);
  const correct = await apiWrite(page, `/projects/${projectId}/submittals/${openSubmittalId(page)}/corrections`, {
    data: { field: 'remarks', value: 'Not mine to change', reason: 'An engineer tries to correct a value.' },
  });
  await expectRoleRefused(correct);

  await page.context().clearCookies();
  await signIn(page, manager);
  await page.goto('/month-end');
  await expect(page.getByTestId('no-access')).toContainText('Only administrators close months', { timeout: 30_000 });
  const close = await apiWrite(page, `/projects/${projectId}/snapshots/2026-08/close`, { data: { logType: 'MS' } });
  await expectRoleRefused(close);
});

test('keyboard only: sign in, open the register, open a submittal and close it again', async ({ page }) => {
  const { email, password } = admin();
  await page.goto('/login');
  await tabTo(page, page.getByLabel('Email'));
  await page.keyboard.type(email);
  await tabTo(page, page.getByLabel(/^Password/));
  await page.keyboard.type(password);
  await page.keyboard.press('Enter');
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  await expect(page.getByRole('main')).toBeVisible();
  await tabTo(page, page.getByRole('navigation', { name: 'Main' }).locator('a[href^="/submittals"]').first());
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/submittals/, { timeout: 30_000 });
  await tableLoaded(page);
  const firstRow = page.locator('tbody tr[tabindex="0"]').first();
  await tabTo(page, firstRow, 150);
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('heading').first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(firstRow).toBeFocused();
});
