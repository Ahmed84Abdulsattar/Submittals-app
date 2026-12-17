import type { Locator, Page } from '@playwright/test';
import { join } from 'node:path';
import {
  ACCOUNTS,
  expect,
  expectTableLoaded,
  openFiles,
  openRow,
  openUploadPanel,
  projectCard,
  submitLogin,
  test,
  selectProject,
} from './helpers';
import { sdUnifiedFileFor } from './workbooks';
import { Recorder } from './walkthrough-recorder';

/**
 * Stakeholder walkthrough (manual, `@screenshots`, skipped by the normal gate): screenshots of the demo build with the
 * element to click for the next step. `node scripts/demo/build-walkthrough.mjs <out>` turns them into one HTML file.
 * Out folder: $WALKTHROUGH_OUT (default test-results/walkthrough).
 */
const OUT = process.env.WALKTHROUGH_OUT ?? join(process.cwd(), 'test-results', 'walkthrough');

test.setTimeout(300_000);
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'light' });

type Rec = Recorder;
const nav = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

/**
 * The side panel is passed `overlay` at every width, so a side-panel link or Esc collapses it (and saves that): "[" expands
 * it again so every shot shows the labelled panel.
 */
async function expandNav(page: Page): Promise<void> {
  if ((await page.getByRole('dialog').count()) > 0 || (await page.locator('[data-nav="collapsed"]').count()) === 0) return;
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  await page.keyboard.press('[');
  await expect(page.locator('[data-nav="expanded"]')).toHaveCount(1);
}

async function escape(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expandNav(page);
}

async function navTo(page: Page, name: string): Promise<void> {
  await nav(page, name).click();
  await expect(page.locator('[data-nav]')).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  await expandNav(page);
}

async function closeDialogs(page: Page): Promise<void> {
  for (let i = 0; i < 3 && (await page.getByRole('dialog').count()) > 0; i++) await escape(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function overview(page: Page, rec: Rec): Promise<void> {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(ACCOUNTS.admin.email);
  await page.getByLabel(/^Password/).fill(ACCOUNTS.admin.password);
  const signIn = page.getByRole('button', { name: 'Sign in' });
  // The sign-in page itself raises a "Your session has ended" toast (a request before sign-in): close it for the shot.
  await page.waitForTimeout(1_000);
  const toasts = page.getByRole('region', { name: 'Notifications' }).getByRole('button');
  for (let i = 0; i < 3 && (await toasts.count()) > 0; i++) await toasts.first().click();
  await rec.shot(page, { id: 'sign-in', group: 'Overview', title: 'Sign in', caption: 'Everyone signs in with their Innovo e-mail address. An administrator creates each account; there is no self sign-up.' }, signIn);
  await submitLogin(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 30_000 });
  // A "session ended" toast left from the sign-in page would sit on every shot: start the session on a fresh load.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 30_000 });
  // The banner shows one active project at a time (Tower Residences first); its link opens the project.
  const banner = page.locator('header.ui-photo-banner', { has: page.getByRole('heading', { level: 1, name: 'Portfolio' }) });
  const tile = banner.getByRole('link', { name: /^i128\s*Tower Residences/ });
  await expect(banner.locator('img')).toHaveCount(1, { timeout: 30_000 });
  await rec.shot(page, { id: 'portfolio', group: 'Overview', title: 'Portfolio dashboard', caption: 'The Portfolio dashboard shows every project at a glance: the projects one at a time in the banner and the key figures for the whole company. Open a project from the banner or choose it by typing its code.' }, tile, { focus: page.getByRole('heading', { level: 1 }) });
  await tile.click();
  await expect(page).toHaveURL(/\/projects\/i128$/);
  const help = page.getByTestId('kpi-approved').getByRole('button', { name: 'How is Approved counted?' });
  await expect(help).toBeVisible({ timeout: 30_000 });
  await rec.shot(page, { id: 'project-dashboard', group: 'Overview', title: 'Project dashboard', caption: 'Each project has its own dashboard with its photo and the main figures from its Excel log: approved, under review, revise / rejected and overdue.' }, help);
  await help.click();
  await expect(page.getByRole('dialog', { name: 'How is this counted?' })).toBeVisible();
  await rec.shot(page, { id: 'how-counted', group: 'Overview', title: 'How is this counted?', caption: 'Every figure explains, in plain words, how it is counted. The rules are the same as in the Excel template, so the numbers match.' }, nav(page, 'Register'));
  await escape(page);
}

/** The register's stack tag: "R1, 3 revisions, show revisions of SD-ARC-001" (A11Y-D2); group 1 is the Ref. No. */
const SHOW_REVISIONS = /show revisions of (.+)$/;

async function logs(page: Page, rec: Rec): Promise<void> {
  await navTo(page, 'Register');
  await expect(page).toHaveURL(/\/submittals/);
  await expectTableLoaded(page);
  const rows = page.locator('tbody').getByRole('row');
  const multi = rows.filter({ has: page.getByRole('button', { name: SHOW_REVISIONS }) }).first();
  const hasMulti = (await multi.count()) > 0;
  const row = hasMulti ? multi : rows.first();
  const tag = hasMulti ? await row.getByRole('button', { name: SHOW_REVISIONS }).first().getAttribute('aria-label') : null;
  const ref = SHOW_REVISIONS.exec(tag ?? '')?.[1] ?? '';
  // Search for a submittal with several revisions, so the shot keeps the page header and the row is on screen.
  if (ref !== '') {
    await page.getByRole('main').getByRole('searchbox').first().fill(ref);
    await expect(rows.first()).toContainText(ref, { timeout: 30_000 });
    await expectTableLoaded(page);
  }
  const target = ref === '' ? row : rows.filter({ hasText: ref }).first();
  await rec.shot(page, { id: 'register', group: 'Logs', title: 'Register', caption: 'The Register lists the submittals one log at a time: Shop Drawings, Materials or As Built. It opens on the project you were looking at; choose "All projects" to see every project. Search, filter, or click a row to open it.' }, target.getByRole('cell').nth(1), { focus: page.getByRole('heading', { level: 1 }) });
  const drawer = await openRow(page, ref === '' ? /.+/ : ref);
  const tab = drawer.getByRole('tab', { name: 'Revisions' });
  await rec.shot(page, { id: 'submittal', group: 'Logs', title: 'Submittal details', caption: 'A submittal opens on the side with its dates, consultant code, status and comments, exactly as in the Excel log.' }, tab);
  await tab.click();
  await expect(drawer.getByRole('region', { name: 'Revision history' })).toBeVisible();
  await rec.shot(page, { id: 'revisions', group: 'Logs', title: 'Revision history', caption: 'The Revisions tab shows every revision of the submittal. Only the latest revision is counted in the figures.' }, nav(page, 'Import'));
  await closeDialogs(page);
}

async function importFlow(page: Page, rec: Rec): Promise<void> {
  await navTo(page, 'Import');
  await expect(page.getByRole('heading', { level: 1, name: 'Import' })).toBeVisible({ timeout: 30_000 });
  const upload = page.getByRole('button', { name: 'Upload Excel' }).first();
  await rec.shot(page, { id: 'import', group: 'Import', title: 'Import', caption: 'Import is where the Excel logs come in: read from SharePoint, or uploaded by hand when needed.' }, upload, { focus: page.getByRole('heading', { level: 1 }) });
  const dialog = await openUploadPanel(page);
  const zone = dialog.locator('[role="group"][data-over]');
  await rec.shot(page, { id: 'upload', group: 'Import', title: 'Upload Excel', caption: 'Drop the Excel log onto the panel, or choose it. The app reads the project and the log type from the file itself.' }, zone);
  await dialog.locator('input[type="file"]').setInputFiles(sdUnifiedFileFor('i121'));
  const importButton = dialog.getByRole('button', { name: /^Import( \d+ submittals?)?$/ });
  await expect(importButton).toBeVisible({ timeout: 60_000 });
  await rec.shot(page, { id: 'summary', group: 'Import', title: 'Check before importing', caption: 'A summary shows what the file contains and what it will change. Nothing is saved until you click Import.' }, importButton);
  await importButton.click();
  await expect(dialog.getByRole('region', { name: 'Import finished' })).toBeVisible({ timeout: 60_000 });
  await rec.shot(page, { id: 'import-done', group: 'Import', title: 'Import finished', caption: 'The import is done. The dashboards and the register show the new figures straight away.' }, nav(page, 'Import'));
}

async function filesFlow(page: Page, rec: Rec): Promise<void> {
  await openFiles(page);
  await expandNav(page);
  await expectTableLoaded(page);
  const fileRows = page.locator('tbody').getByRole('row').filter({ has: page.getByRole('cell') });
  const ours = fileRows.filter({ hasText: 'i121-shop-drawing-log' }).first();
  const badge = ours.getByRole('link', { name: /to review$/ });
  const hasBadge = (await badge.count()) > 0;
  await rec.shot(page, { id: 'files', group: 'Import', title: 'Files', caption: 'Files keeps every uploaded log and what it changed. The small badge counts the rows held back because something was missing.' }, hasBadge ? badge : ours.getByRole('cell').first());
  if (hasBadge) await badge.click();
  else await ours.getByRole('cell').first().click();
  await expect(page.getByText('What this file did')).toBeVisible({ timeout: 30_000 });
  const review = page.locator('#review');
  await expect(review).toBeVisible({ timeout: 30_000 });
  await rec.shot(page, { id: 'rows-to-review', group: 'Import', title: 'Rows to review', caption: 'Rows with missing information are not counted until someone accepts or rejects them, one by one or as a group.' }, nav(page, 'Progress'), { focus: review });
}

async function followUp(page: Page, rec: Rec): Promise<void> {
  await navTo(page, 'Progress');
  await selectProject(page, 'Tower Residences');
  const axis = page.getByRole('radiogroup', { name: 'Pick a month' });
  await expect(axis).toBeVisible({ timeout: 30_000 });
  await rec.shot(page, { id: 'progress', group: 'Follow-up', title: 'Progress', caption: 'Progress shows the last 12 months. Closed months are frozen month-end reports; the current month is live.' }, nav(page, 'Subcontractors'), { focus: axis, block: 'end' });
  await navTo(page, 'Subcontractors');
  await expectTableLoaded(page);
  const firm = page.locator('tbody').getByRole('row').filter({ hasText: /al[\s-]?nasr contracting/i }).first().getByRole('cell').nth(1);
  await rec.shot(page, { id: 'subcontractors', group: 'Follow-up', title: 'Subcontractors', caption: 'Subcontractors lists every firm across all projects with their submittal figures. Click a firm to see more.' }, firm);
  await firm.click();
  await expect(page.getByRole('heading', { level: 1, name: /al[\s-]?nasr contracting/i })).toBeVisible({ timeout: 30_000 });
  await rec.shot(page, { id: 'subcontractor', group: 'Follow-up', title: 'One subcontractor', caption: 'One firm on one page: their figures per project, their submittals and their monthly progress.' }, nav(page, 'Issues'), { focus: page.getByRole('heading', { level: 1 }) });
  await issuesAndLessons(page, rec);
}

async function issuesAndLessons(page: Page, rec: Rec): Promise<void> {
  await navTo(page, 'Issues');
  await expectTableLoaded(page);
  const open = page.locator('tbody').getByRole('row').filter({ has: page.getByRole('cell', { name: 'Open', exact: true }) }).first();
  const issueTitle = (await open.getByRole('cell').first().textContent()) ?? '';
  await rec.shot(page, { id: 'issues', group: 'Follow-up', title: 'Issues', caption: 'Issues tracks areas of concern and their impact for the whole company. Each issue is Open, Closed or Reopened.' }, open.getByRole('cell').first());
  const drawer = await openRow(page, issueTitle);
  await expect(drawer.getByRole('button', { name: 'Close issue' })).toBeVisible();
  await rec.shot(page, { id: 'issue', group: 'Follow-up', title: 'Issue details', caption: 'An issue opens on the side to edit. "Close issue" (and later "Reopen issue") changes its status in one click.' }, nav(page, 'Lessons learned'));
  await closeDialogs(page);
  await navTo(page, 'Lessons learned');
  const toggle = page.getByRole('list', { name: 'Lessons' }).locator('button[data-lesson-toggle]').first();
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  await toggle.click();
  await rec.shot(page, { id: 'lessons', group: 'Follow-up', title: 'Lessons learned', caption: 'Lessons learned collects what the teams have learned, so the next project avoids the same problems. A lesson opens in place.' }, nav(page, 'Projects'), { focus: page.getByRole('heading', { level: 1 }) });
  await escape(page);
}

async function admin(page: Page, rec: Rec): Promise<void> {
  await navTo(page, 'Projects');
  const card = projectCard(page, 'i128');
  await expect(card).toBeVisible({ timeout: 30_000 });
  await rec.shot(page, { id: 'projects', group: 'Admin', title: 'Projects', caption: 'Administrators see every project as a card with its photo, code and status.' }, card, { focus: page.getByRole('heading', { level: 1 }) });
  await card.getByRole('link').first().click();
  const photo = page.getByRole('region', { name: 'Project photo', exact: true });
  await expect(photo).toBeVisible({ timeout: 30_000 });
  await expect(photo.locator('figure img.ui-photo-whole').first()).toHaveAttribute('data-loaded', '', { timeout: 30_000 });
  await rec.shot(page, { id: 'project-settings', group: 'Admin', title: 'Project settings', caption: 'Each project has its own settings, including the photo used on its dashboard. "Change photo" opens the photo editor.' }, null, { focus: photo });
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await palette.getByRole('combobox').fill('Tower');
  await expect(palette.getByRole('option').first()).toBeVisible({ timeout: 30_000 });
  const accountMenu = page.getByRole('button', { name: /account menu$/ });
  await rec.shot(page, { id: 'search', group: 'Admin', title: 'Search anywhere (Ctrl+K)', caption: 'Press Ctrl+K on any page to search pages, projects, submittals and files, and jump straight there.' }, accountMenu);
  await closeDialogs(page);
  await accountMenu.click();
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 30_000 });
  await rec.shot(page, { id: 'dark', group: 'Admin', title: 'Dark theme', caption: 'A dark theme is in the menu under your name, for anyone who prefers it. That is the end of the tour.' }, null, { focus: page.getByRole('heading', { level: 1 }) });
}

test('stakeholder walkthrough @screenshots', async ({ page }) => {
  const rec = new Recorder(OUT);
  await overview(page, rec);
  await logs(page, rec);
  await importFlow(page, rec);
  await filesFlow(page, rec);
  await followUp(page, rec);
  await admin(page, rec);
  expect(rec.count).toBe(23);
});
