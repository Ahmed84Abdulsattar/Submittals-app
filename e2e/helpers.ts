import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { REPORT_DATE, type UploadFile } from './workbooks';

/**
 * Every test runs with the mock API clock pinned to the report date of the fixtures (2026-10-19): the mock runs in the
 * page, so a fixed browser clock fixes "today" for overdue, late vs plan, monthly progress and closed months.
 * Each Playwright test gets a fresh browser context, so IndexedDB "innovo-mock-api" starts with the seeded demo data.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date(`${REPORT_DATE}T09:00:00Z`));
    await use(page);
  },
});
export { expect };

/** Demo accounts of the mock seed (public demo data, apps/web/src/mocks/users.ts); D61: no password holds the e-mail name. */
export const ACCOUNTS = {
  admin: { email: 'admin@innovogroup.com', password: 'Demo-Amira-2026!', name: 'Amira Admin' },
  tm: { email: 'tm@innovogroup.com', password: 'Demo-Tariq-2026!', name: 'Tariq Technical Manager' },
  engineer: { email: 'engineer@innovogroup.com', password: 'Demo-Elena-2026!', name: 'Elena Engineer' },
  viewer: { email: 'viewer@innovogroup.com', password: 'Demo-Victor-2026!', name: 'Victor Viewer' },
} as const;
export type AccountKey = keyof typeof ACCOUNTS;

export async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
}

/** Logs in through the login form and waits until the app shell is shown. */
export async function loginAs(page: Page, who: AccountKey): Promise<void> {
  await page.goto('/login');
  await submitLogin(page, ACCOUNTS[who].email, ACCOUNTS[who].password);
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  await expect(page.getByRole('main')).toBeVisible();
}

/** Escapes text for use inside a RegExp. */
export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A lesson's open / close toggle (A11Y-D2: named by its visible text, "<title> Next time <recommendation>", no aria-label).
 * With `title`, only the lesson whose title is exactly that text.
 */
export const lessonToggle = (page: Page, title?: string): Locator => {
  const toggles = page.locator('button[data-lesson-toggle]');
  return title === undefined ? toggles : toggles.filter({ has: page.getByText(title, { exact: true }) });
};

/** The visible title of a lesson toggle (its first line). */
export const lessonTitleOf = async (toggle: Locator): Promise<string> => (await toggle.locator('span').first().innerText()).trim();

/** Accessible name of the user-menu button: "<name>, <role>, account menu" (A11Y-D2, WCAG 2.5.3: the visible text comes first). */
export const ACCOUNT_MENU = /account menu$/;

export async function logout(page: Page): Promise<void> {
  // A side panel left open (e.g. the Upload Excel panel after an import) has a scrim over the account menu.
  if (await page.getByRole('dialog').first().isVisible()) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  // UX v2: the user menu sits in the foot of the side panel (the phone bar below 768 px); hidden elements are never matched.
  await page.getByRole('button', { name: ACCOUNT_MENU }).click();
  await page.getByRole('menuitem', { name: /sign out|log out/i }).or(page.getByRole('button', { name: /sign out|log out/i })).first().click();
  await expect(page).toHaveURL(/\/login/);
}

/** The three logs (D40, D41, ADR-0015): always viewed one at a time, default Shop Drawings; there is no "Both logs". */
export type LogTypeCode = 'SD' | 'MS' | 'AB';
export const LOG_LABELS = { SD: 'Shop Drawings', MS: 'Materials', AB: 'As Built' } as const satisfies Record<LogTypeCode, string>;
export type LogLabel = (typeof LOG_LABELS)[LogTypeCode];

/** Radio of the Log switch (a segmented control); below 640 px it sits in the "Filters" panel (open it first). */
export const logRadio = (page: Page, name: LogLabel): Locator =>
  page.getByRole('radiogroup', { name: 'Log' }).getByRole('radio', { name, exact: true });

/** Opens the month picker of /progress (a popover behind the "<Month YYYY> <state>, choose a month" button, A11Y-D2). */
export async function openMonths(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: /, choose a month$/ });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

/** Opens the "Filters (n)" panel of the filter bar (it starts closed unless the URL carries panel filters). */
export async function openFilters(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: /^Filters/ });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** Navigates through the side panel (wide screens) by link name, e.g. "Register". */
export async function goViaNav(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
}

/** Opens the one-step "Upload Excel" panel on /import (the header button is always there). */
export async function openUploadPanel(page: Page): Promise<Locator> {
  const dialog = page.getByRole('dialog', { name: 'Upload Excel' });
  if (!(await dialog.isVisible())) await page.getByRole('button', { name: 'Upload Excel' }).click();
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Adds one project or person to a multi-pick (a field with a list; the chosen ones are chips under it), then closes its list. */
export async function addToPick(scope: Locator, label: string, search: string): Promise<void> {
  const field = scope.getByRole('combobox', { name: label, exact: true });
  await field.fill(search);
  await scope.page().getByRole('listbox', { name: label, exact: true }).getByRole('option').first().click();
  await field.press('Escape');
}

/** A file saved before the one in use is imported with "Use the older file" instead of "Import n submittals". */
const IMPORT_BUTTON = /^(Import( \d+ submittals?)?|Use the older file)$/;
/** The result panel: imported, or (a first current-template file of an old-format log) held for an administrator. */
const IMPORT_RESULT = /^(Import finished|File read, not used yet)$/;

/**
 * Uploads a workbook on /import in ONE step: choose the file, wait for the summary (format, project and counts are read
 * from the file), click Import and wait for the result. `checkOnly` stops at the summary (nothing is imported; the caller cancels). `members` gives those accounts access to a project the import created.
 */
export async function uploadLog(page: Page, file: UploadFile, options: { checkOnly?: boolean; members?: readonly AccountKey[] } = {}): Promise<Locator> {
  await page.goto('/import', { waitUntil: 'networkidle' });
  const dialog = await openUploadPanel(page);
  await dialog.locator('input[type="file"]').setInputFiles(file);
  const importButton = dialog.getByRole('button', { name: IMPORT_BUTTON });
  await expect(importButton).toBeVisible({ timeout: 60_000 });
  if (options.checkOnly === true) return dialog;
  await importButton.click();
  await expect(dialog.getByRole('region', { name: IMPORT_RESULT })).toBeVisible({ timeout: 60_000 });
  if (options.members && options.members.length > 0) {
    await dialog.getByRole('button', { name: 'Choose who can see this project' }).click();
    for (const who of options.members) await addToPick(dialog, 'Who can see this project', ACCOUNTS[who].email);
    await dialog.getByRole('button', { name: 'Save access' }).click();
    await expect(dialog.getByRole('button', { name: 'Choose who can see this project' })).toBeVisible();
  }
  return dialog;
}

/**
 * Old-format log. The analysis detects the project when it can (a Project Code cell or a code in the file name);
 * the code and name are then behind "Change the project". The test opens them only when the detected project differs.
 */
export async function uploadLegacyLog(page: Page, file: UploadFile, project: { code: string; name: string }): Promise<void> {
  await page.goto('/import', { waitUntil: 'networkidle' });
  const dialog = await openUploadPanel(page);
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(dialog.getByRole('button', { name: IMPORT_BUTTON })).toBeVisible({ timeout: 60_000 });
  const code = dialog.getByLabel('Project Code');
  if (!(await code.isVisible())) {
    const summary = (await dialog.textContent()) ?? '';
    if (!summary.toLowerCase().includes(project.code.toLowerCase())) await dialog.getByRole('button', { name: 'Change the project' }).click();
  }
  if (await code.isVisible()) await code.fill(project.code);
  const name = dialog.getByLabel('Project name');
  if (await name.isVisible()) await name.fill(project.name);
  await dialog.getByRole('button', { name: IMPORT_BUTTON }).click();
  await expect(dialog.getByRole('region', { name: 'Import finished' })).toBeVisible({ timeout: 60_000 });
}

/** Opens the Files page (every uploaded file): Import in the side panel, then "All files". */
/** The upload panel stays open after an import (it offers "Open register"); its scrim covers the side panel. */
async function closeOpenDialogs(page: Page): Promise<void> {
  for (let i = 0; i < 3 && (await page.getByRole('dialog').count()) > 0; i++) await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

export async function openFiles(page: Page): Promise<void> {
  await closeOpenDialogs(page);
  // Files has no side-panel entry of its own (ADR-0026): it is opened from the Import hub.
  await goViaNav(page, 'Import');
  await page.getByRole('link', { name: 'All files', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Files' })).toBeVisible();
}

/** Opens the file whose name contains the text from the Files table. */
export async function openFile(page: Page, text: string | RegExp): Promise<void> {
  await openFiles(page);
  // v4: grouped view has group header rows (a th, no cells) that also name the project: keep file rows only. The
  // Status cell holds an "In use" button, so click the File cell (first cell) to open the detail.
  const fileRows = page.locator('tbody').getByRole('row').filter({ has: page.getByRole('cell') });
  await fileRows.filter({ hasText: text }).first().getByRole('cell').first().click();
  await expect(page.getByText('What this file did')).toBeVisible();
}

/** The card grid of the Projects page (D47): a list "All projects", one list item (card) per project. */
export const projectCards = (page: Page): Locator => page.getByRole('list', { name: 'All projects', exact: true }).getByRole('listitem');

/**
 * One project card by its Project Code. The code is its own line on the card (matched exactly, so "i12" never matches
 * "i128"); the cover's ring tile repeats it, which `has` allows.
 */
export const projectCard = (page: Page, code: string): Locator =>
  projectCards(page).filter({ has: page.getByText(code, { exact: true }) }).first();

/** Opens the Projects page and then the project page of the given code through its card (admins). */
export async function openProjectSettings(page: Page, code: string): Promise<void> {
  await closeOpenDialogs(page);
  await goViaNav(page, 'Projects');
  // The project name is the card's one link, stretched over the whole card (the status chip and menu are buttons).
  await projectCard(page, code).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${encodeURIComponent(code)}/settings`));
  await expect(page.getByRole('link', { name: 'All projects' })).toBeVisible();
}

/** Admin uploads the Material sample; an admin commit creates the project ACTIVE (no approval step). */
export async function importMsSample(page: Page, file: UploadFile): Promise<void> {
  await loginAs(page, 'admin');
  await uploadLog(page, file);
}

/** The choices of a dropdown field: opens it, reads them and closes it again. */
export async function optionsOf(field: Locator): Promise<string[]> {
  await field.click();
  const options = field.page().getByRole('listbox').getByRole('option');
  await expect(options.first()).toBeVisible();
  const texts = (await options.allInnerTexts()).map((t) => t.trim());
  await field.press('Escape');
  return texts;
}

/** Opens a dropdown field and clicks the choice with this value, or with this visible text. */
export async function chooseOption(field: Locator, choice: string | { label: string }): Promise<void> {
  await field.click();
  const list = field.page().getByRole('listbox');
  await (typeof choice === 'string' ? list.locator(`[role="option"][data-value="${choice}"]`) : list.getByRole('option', { name: choice.label, exact: true })).click();
  await expect(list).toHaveCount(0);
}

/** The Project picker: a combobox you type a project code or name into. */
export const projectPicker = (page: Page): Locator => page.getByRole('combobox', { name: 'Project' });

/** Types `text` into the Project picker and returns the first matching option (its `data-value` is the project id). */
async function findProjectOption(page: Page, text: string): Promise<Locator> {
  const picker = projectPicker(page);
  await picker.click();
  await picker.fill(text);
  const option = page.getByRole('option').filter({ hasText: text }).first();
  await expect(option).toBeVisible();
  return option;
}

/** Picks the project whose code or name contains `text` in the Project picker. */
export async function selectProject(page: Page, text: string): Promise<void> {
  const option = await findProjectOption(page, text);
  const value = await option.getAttribute('data-value');
  await option.click();
  await expect(projectPicker(page)).toHaveAttribute('data-value', value ?? '');
  await page.waitForLoadState('networkidle');
}

/** Id of the project whose code or name contains `text`, read from the Project picker on the current page. */
async function pickerIdOf(page: Page, text: string): Promise<string> {
  const id = await (await findProjectOption(page, text)).getAttribute('data-value');
  await page.keyboard.press('Escape');
  if (id === null) throw new Error('Unknown project ' + text);
  return id;
}

/** Opens the register of the project whose name contains `text` for one log type, through the URL state. */
export async function openRegisterOf(page: Page, text: string, logType: LogTypeCode): Promise<void> {
  await page.goto('/submittals');
  const id = await pickerIdOf(page, text);
  // Shop Drawings is the default and is left out of the URL; only logType=MS / AB appear.
  await page.goto('/submittals?project=' + String(id) + (logType === 'SD' ? '' : '&logType=' + logType));
  // A project with one log states it as text (no switch, D53); with several the chosen radio is checked.
  const single = page.locator('[data-single-log]');
  await expect(single.or(logRadio(page, LOG_LABELS[logType]))).toBeVisible();
  if (await single.isVisible()) await expect(single).toHaveText(LOG_LABELS[logType]);
  else await expect(logRadio(page, LOG_LABELS[logType])).toHaveAttribute('aria-checked', 'true');
}

/** Id of the project whose name contains `text` (read from the Project filter of the register). */
export async function projectIdOf(page: Page, text: string): Promise<string> {
  await page.goto('/submittals');
  return pickerIdOf(page, text);
}

/** One summary tile: `data-testid="kpi-<name>"` holds the label, the percentage and the count text. */
export const kpiTile = (page: Page, name: string): Locator => page.getByTestId(`kpi-${name}`);

/** Register / table with real data: not busy (no skeleton rows) and at least one body row. */
export async function expectTableLoaded(page: Page): Promise<void> {
  await expect(page.locator('table[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole('row').nth(1)).toBeVisible({ timeout: 30_000 });
}

/** Register filtered count, e.g. "40 submittals" (exact, no substring match). */
export async function expectRegisterTotal(page: Page, count: number): Promise<void> {
  await expect(page.getByTestId('register-total')).toHaveText(`${count} ${count === 1 ? 'submittal' : 'submittals'}`, {
    timeout: 30_000,
  });
}

/** Clicks a body row containing `text` and waits for the detail drawer. */
export async function openRow(page: Page, text: string | RegExp): Promise<Locator> {
  const drawer = page.getByRole('dialog');
  // Never click while the table is busy: it may still show stale rows.
  await expectTableLoaded(page);
  await expect(async () => {
    if (!(await drawer.isVisible())) await page.locator('tbody').getByRole('row').filter({ hasText: text }).first().click({ timeout: 2_000 });
    await expect(drawer).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  return drawer;
}

/** The page itself must never scroll sideways (WCAG 1.4.10 reflow). */
export async function expectNoHorizontalPageScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
