import { expect, type Locator, type Page, test as base } from '@playwright/test';
import { REPORT_DATE, type UploadFile } from './workbooks';

/**
 * The browser shows the same day as the server of the checks (FIXED_TODAY, scripts/dev/live-stack.mjs), so overdue, late
 * vs plan and the months are those of the fixtures (docs/data/fixtures).
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date(`${REPORT_DATE}T09:00:00Z`));
    await use(page);
  },
});
export { expect };

export interface Account {
  readonly email: string;
  readonly password: string;
}

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} is not set; use pnpm test:e2e.`);
  return value;
};

/** The first admin with the password the seed printed; it must be changed at the first sign-in (D61). */
export const firstAdmin = (): Account => ({ email: required('E2E_ADMIN_EMAIL'), password: required('E2E_ADMIN_PASSWORD') });
/** The password the admin chooses in the first check, on a database that is deleted afterwards. */
export const CHOSEN_PASSWORD = 'Strong-Lantern-2026#';
/** The first admin after the first check changed the password. */
export const admin = (): Account => ({ email: firstAdmin().email, password: CHOSEN_PASSWORD });
/** Accounts the main path creates (app.spec.ts) and the other flows reuse; their passwords are chosen at first sign-in. */
export const manager: Account = { email: 'tariq@innovogroup.com', password: 'Silver-Bridge-2026#' };
export const viewer: Account = { email: 'vera@innovogroup.com', password: 'Quiet-Harbour-2026#' };

export async function submitLogin(page: Page, { email, password }: Account): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
}

export async function signIn(page: Page, account: Account): Promise<void> {
  await submitLogin(page, account);
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  await expect(page.getByRole('main')).toBeVisible();
}

/** First sign-in with a given password: the app asks for a new one before anything else. */
export async function firstSignIn(page: Page, account: Account, next: string): Promise<void> {
  await submitLogin(page, account);
  await expect(page).toHaveURL(/\/change-password/, { timeout: 30_000 });
  await page.getByLabel('Current password').fill(account.password);
  await page.getByLabel(/^New password/).fill(next);
  await page.getByLabel('Confirm new password').fill(next);
  await page.getByRole('button', { name: /save password|change password/i }).click();
  // The app opens on the dashboard at once.
  await expect(page).not.toHaveURL(/change-password/, { timeout: 30_000 });
  await expect(page.getByRole('main')).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: /account menu$/ }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** Opens Upload Excel on the Import page and chooses the file; returns the dialog with the file analysed. */
export async function chooseUpload(page: Page, file: UploadFile): Promise<Locator> {
  await page.goto('/import');
  await page.getByRole('button', { name: 'Upload Excel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Upload Excel' });
  await dialog.locator('input[type="file"]').setInputFiles(file);
  return dialog;
}

/** Uploads a log on the Import page in one step and waits until it is imported. */
export async function uploadLog(page: Page, file: UploadFile): Promise<Locator> {
  const dialog = await chooseUpload(page, file);
  await dialog.getByRole('button', { name: /^Import \d+ submittals?$/ }).click({ timeout: 60_000 });
  await expect(dialog.getByRole('region', { name: 'Import finished' })).toBeVisible({ timeout: 60_000 });
  return dialog;
}

/** One summary tile: the label, the percentage and the count text. */
export const kpiTile = (page: Page, name: string): Locator => page.getByTestId(`kpi-${name}`);

export async function expectRegisterTotal(page: Page, count: number): Promise<void> {
  await expect(page.locator('table[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('register-total')).toHaveText(`${count} submittal${count === 1 ? '' : 's'}`, { timeout: 30_000 });
}

/** Opens a dropdown field and clicks the choice with this text. */
export async function chooseOption(field: Locator, label: string): Promise<void> {
  await field.click();
  await field.page().getByRole('listbox').getByRole('option', { name: label, exact: true }).click();
}

/** An administrator creates an account; returns the one-time password shown on the screen. */
export async function createUser(page: Page, user: { name: string; email: string; role: string; project: string }): Promise<string> {
  await page.goto('/users');
  await page.getByRole('button', { name: /new user|add user/i }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill(user.email);
  await dialog.getByLabel('Name').fill(user.name);
  await chooseOption(dialog.getByRole('combobox', { name: 'Role' }), user.role);
  const projects = dialog.getByRole('combobox', { name: 'Projects', exact: true });
  await projects.fill(user.project);
  await page.getByRole('listbox', { name: 'Projects', exact: true }).getByRole('option').first().click();
  await projects.press('Escape');
  await dialog.getByRole('button', { name: 'Create user' }).click();
  return (await page.getByTestId('temporary-password').innerText()).trim();
}

/** The id of a project, by its code (Month-end and Progress name the project by id in the address). */
export async function projectIdOf(page: Page, code: string): Promise<string> {
  const list = (await (await page.request.get('/api/projects')).json()) as { items: { id: string; code: string }[] };
  const project = list.items.find((p) => p.code.toLowerCase() === code.toLowerCase());
  if (project === undefined) throw new Error(`No project ${code}`);
  return project.id;
}

/**
 * Waits until the page's table has loaded: first that a table is there at all (before it renders, "no busy table" is
 * already true), then that it is no longer busy (its placeholder rows are gone).
 */
export async function tableLoaded(page: Page): Promise<void> {
  await expect(page.getByRole('table').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('table[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
}

/** Opens the first submittal of the register shown; the drawer is headed by a Ref. No. of that row. */
export async function openFirstRow(page: Page): Promise<Locator> {
  await tableLoaded(page);
  // Rows that open a submittal take the keyboard focus; loading placeholder rows do not.
  const row = page.locator('tbody tr[tabindex="0"]').first();
  const rowText = await row.innerText();
  await row.click();
  const drawer = page.getByRole('dialog');
  const heading = drawer.getByRole('heading').first();
  await expect(heading).toBeVisible();
  const ref = (await heading.innerText()).trim();
  expect(ref, 'the drawer heading').not.toBe('');
  expect(rowText, 'the drawer belongs to the row that was clicked').toContain(ref);
  return drawer;
}
