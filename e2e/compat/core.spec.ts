import {
  ACCOUNTS,
  expect,
  expectNoHorizontalPageScroll,
  expectRegisterTotal,
  expectTableLoaded,
  loginAs,
  logout,
  openFilters,
  openRow,
  projectIdOf,
  test,
  uploadLog,
  chooseOption,
} from '../helpers';
import { SD_EXPECTED, SD_PROJECT_CODE, sdSyntheticFile } from '../workbooks';
import { bodyLuminance, switchTheme, trackPageErrors } from './compat-helpers';

/**
 * Compact cross-browser suite (test plan D60/D63): the main flows on every engine and viewport of
 * playwright.compat.config.ts (Chromium, Firefox, WebKit; 360 / 390 / 768 / 1440 px). Final states only, motion reduced.
 * Every test also fails on an uncaught page error, the most common cross-engine breakage.
 */
test.use({ reducedMotion: 'reduce' });

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = trackPageErrors(page);
});
test.afterEach(async ({ page }) => {
  expect(errors, 'uncaught page errors').toEqual([]);
  await expectNoHorizontalPageScroll(page);
});

test('sign-in: the eye shows and hides the password, then sign-in opens the Portfolio dashboard', async ({ page }) => {
  await page.goto('/login');
  const field = page.getByLabel(/^Password/);
  await field.fill(ACCOUNTS.engineer.password);
  const show = page.getByRole('button', { name: 'Show password' });
  await expect(show).toHaveAttribute('aria-pressed', 'false');
  await show.click();
  await expect(field).toHaveAttribute('type', 'text');
  const hide = page.getByRole('button', { name: 'Hide password' });
  await expect(hide).toHaveAttribute('aria-pressed', 'true');
  await hide.click();
  await expect(field).toHaveAttribute('type', 'password');
  await expect(field).toHaveValue(ACCOUNTS.engineer.password);

  await page.getByLabel('Email').fill(ACCOUNTS.engineer.email);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('kpi-total-value')).toHaveText(/^[\d,]+$/, { timeout: 30_000 });
});

test('register: search and the Status filter narrow the rows; a row opens its drawer and Esc closes it', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/submittals');
  await expectTableLoaded(page);
  const total = page.getByTestId('register-total');
  await expect(total).toHaveText(/^[\d,]+ submittals?$/);
  const before = await total.innerText();

  await page.getByLabel('Search', { exact: true }).fill('zzz-no-such-reference');
  await expectRegisterTotal(page, 0);
  await page.getByRole('list', { name: 'Active filters' }).getByRole('button', { name: 'Clear filters' }).click();
  await expect(total).toHaveText(before);

  await openFilters(page);
  await chooseOption(page.getByLabel('Status', { exact: true }), 'A');
  await expect(total).not.toHaveText(before);

  const drawer = await openRow(page, /.+/);
  await expect(drawer.getByText(/\bRev(ision)?\s*\d+\b/).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('progress: the month axis and the 12-month table render for a project', async ({ page }) => {
  await loginAs(page, 'engineer');
  const id = await projectIdOf(page, 'Tower Residences');
  await page.goto(`/progress?project=${id}`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('radiogroup', { name: 'Pick a month' })).toBeVisible({ timeout: 30_000 });
  const table = page.getByRole('table', { name: 'Monthly progress, last 12 months' });
  await expect(table).toBeVisible({ timeout: 30_000 });
  // A header row plus one row per month (a totals row may follow).
  await expect.poll(() => table.getByRole('row').count()).toBeGreaterThanOrEqual(13);
});

test('issues: the list loads and an issue opens in its drawer', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/issues');
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expectTableLoaded(page);
  const drawer = await openRow(page, /.+/);
  await expect(drawer.getByLabel('Title')).not.toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('import: the upload panel reads the Shop Drawing file in the browser and shows the manifest', async ({ page }) => {
  await loginAs(page, 'admin');
  const dialog = await uploadLog(page, sdSyntheticFile(), { checkOnly: true });
  await expect(dialog.getByRole('button', { name: `Import ${SD_EXPECTED.rowsImported} submittals` })).toBeVisible();
  await expect(dialog.getByRole('definition').filter({ hasText: SD_PROJECT_CODE }).first()).toBeVisible();
  // Cancel drops the file (nothing is imported) and the panel offers the drop zone again; Esc closes the panel.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog.getByRole('button', { name: 'Choose a file' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('dark mode: the theme button switches to dark, the choice survives a reload, and back to light', async ({ page }) => {
  await loginAs(page, 'admin');
  const light = await bodyLuminance(page);
  await switchTheme(page, 'dark');
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('main')).toBeVisible();
  const dark = await bodyLuminance(page);
  expect(dark, 'dark body background').toBeLessThan(0.2);
  expect(dark).toBeLessThan(light);
  await switchTheme(page, 'light');
});

test('sign out returns to the sign-in page and a protected page asks to sign in again', async ({ page }) => {
  await loginAs(page, 'viewer');
  await logout(page);
  await page.goto('/submittals');
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
});
