import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';
// Relative on purpose (as workbooks.ts): the root package does not depend on the workspace packages.
import { readWorkbook } from '../packages/importer/src/sheet-reader';
import { expect, expectTableLoaded, loginAs, logout, test, selectProject } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

/* Confirmed with the frontend on 25 Nov: the 404 page's h1 and link, and the All projects export file name. */
const NOT_FOUND_HEADING = 'Page not found';
const EXPORT_FILE = {
  sd: /^submittals-all-projects-sd-\d{4}-\d{2}-\d{2}\.xlsx$/,
  ms: /^submittals-all-projects-ms-\d{4}-\d{2}-\d{2}\.xlsx$/,
} as const;

const exportButton = (page: Page) => page.getByRole('button', { name: 'Export to Excel' });
const projectSelect = (page: Page) => page.getByRole('main').getByRole('combobox', { name: 'Project', exact: true });

async function registerTotal(page: Page): Promise<number> {
  await expect(page.getByTestId('register-total')).toHaveText(/^[\d,]+ submittals?$/, { timeout: 30_000 });
  return Number((await page.getByTestId('register-total').innerText()).replace(/[^\d]/g, ''));
}

async function download(page: Page): Promise<Download> {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), exportButton(page).click()]);
  return file;
}

interface ExportedSheet {
  readonly header: readonly string[];
  readonly rows: number;
}

/** Every sheet of the exported workbook: its header row (the first row naming the Submittal Ref.) and the data rows below. */
async function readExport(file: Download): Promise<ExportedSheet[]> {
  const bytes = new Uint8Array(await readFile(await file.path()));
  const all = readWorkbook(bytes, readWorkbook(bytes, []).sheetNames);
  return all.sheetNames.flatMap((name) => {
    const rows = all.grid(name)?.rows ?? [];
    const at = rows.findIndex((row) => row.some((cell) => typeof cell === 'string' && /ref/i.test(cell)));
    if (at < 0) return [];
    const header = (rows[at] ?? []).map((cell) => (typeof cell === 'string' ? cell.trim() : ''));
    const data = rows.slice(at + 1).filter((row) => row.some((cell) => cell !== null && cell !== ''));
    return [{ header, rows: data.length }];
  });
}

test.describe('Register export to Excel (D58)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'engineer');
    await page.goto('/submittals');
    await expectTableLoaded(page);
  });

  test('All projects: the file holds every project of the current log, with a Project column', async ({ page }) => {
    await expect(projectSelect(page)).toHaveAttribute('data-value', '');
    await expect(exportButton(page)).not.toHaveAttribute('aria-disabled', 'true');
    const total = await registerTotal(page);
    const file = await download(page);
    expect(file.suggestedFilename()).toMatch(EXPORT_FILE.sd);
    const sheets = await readExport(file);
    expect(sheets.length).toBeGreaterThan(0);
    // One sheet for the log, with a leading Project column (the backend's workbook).
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.header[0]).toBe('Project');
    expect(sheets.reduce((sum, s) => sum + s.rows, 0)).toBe(total);
  });

  test('All projects keeps the chosen log and filters: Materials with a search', async ({ page }) => {
    await page.goto('/submittals?logType=MS');
    await expectTableLoaded(page);
    await page.getByLabel('Search', { exact: true }).fill('MS');
    const total = await registerTotal(page);
    const file = await download(page);
    expect(file.suggestedFilename()).toMatch(EXPORT_FILE.ms);
    const sheets = await readExport(file);
    expect(sheets.reduce((sum, s) => sum + s.rows, 0)).toBe(total);
  });

  test('one project: the file holds that project only, without a Project column', async ({ page }) => {
    await selectProject(page, 'Tower Residences');
    await expectTableLoaded(page);
    const file = await download(page);
    expect(file.suggestedFilename()).toMatch(/^submittals-i128-sd-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const sheets = await readExport(file);
    for (const sheet of sheets) expect(sheet.header).not.toContain('Project');
    const exported = sheets.reduce((sum, s) => sum + s.rows, 0);
    // The total can still show the All projects count right after the switch on a slow machine: wait for it to settle.
    await expect.poll(() => registerTotal(page), { timeout: 30_000 }).toBe(exported);
    expect(exported).toBeGreaterThan(0);
  });
});

test.describe('branded 404 page (D58)', () => {
  test('signed in: an unknown address shows the branded page with a way back to the dashboard', async ({ page }) => {
    await loginAs(page, 'viewer');
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: NOT_FOUND_HEADING })).toBeVisible();
    // The Innovo logo (a hidden white twin exists for dark mode).
    await expect(page.locator('img[alt="Innovo"]:visible')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await main.getByRole('link', { name: 'Go to the dashboard' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('main')).toBeVisible();
    await logout(page);
  });

  test('signed out: the same bare page (no side panel), and a real section still asks to sign in', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: NOT_FOUND_HEADING })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to the dashboard' })).toHaveAttribute('href', '/');
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
    // Under a real section a signed-out visitor is sent to the sign-in page first.
    await page.goto('/submittals/no-such-tab');
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
  });

  test('at 360 px the page fits without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1, name: NOT_FOUND_HEADING })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
