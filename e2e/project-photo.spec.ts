import type { Locator, Page } from '@playwright/test';
import { expect, loginAs, test, selectProject } from './helpers';

/**
 * D43 project photo and banner, on the mock API (demo mode). Seed: Tower Residences (i128), Marina Heights (i125) and
 * Harbour Gate (i150, pending) get generated photos; Palm Court (i121) has none. Only ACTIVE projects are shown in the
 * portfolio banner, one at a time. Motion is reduced: the banner never moves on by itself; the test steps with Next.
 */
test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });

const ACTIVE = [
  { code: 'i128', name: 'Tower Residences', photo: true },
  { code: 'i125', name: 'Marina Heights', photo: true },
  { code: 'i121', name: 'Palm Court', photo: false },
] as const;

/** A valid 1×1 PNG (RGBA): the mock re-encodes it like any upload. */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** The portfolio banner: one active project at a time, named by its "Open project" link. */
const portfolioBanner = (page: Page): Locator =>
  page.locator('header.ui-photo-banner', { has: page.getByRole('heading', { level: 1, name: 'Portfolio' }) });
const shownProject = (page: Page): Locator => portfolioBanner(page).getByRole('link', { name: /Open project/ });

/**
 * D50: Project settings show the photo read-only (a "Project photo" card with the dashboard banner) and one "Change photo" /
 * "Add photo" button; the editor (upload, focal point, Remove) is a dialog, and nothing is sent until its Save.
 */
async function openPhotoCard(page: Page, code: string): Promise<Locator> {
  await page.goto(`/projects/${code}/settings`, { waitUntil: 'networkidle' });
  const card = page.getByRole('region', { name: 'Project photo', exact: true });
  await expect(card).toBeVisible({ timeout: 30_000 });
  return card;
}

/** Opens the photo editor from the card; the PhotoField (a group "Project photo") sits inside the dialog. */
async function openEditor(page: Page, card: Locator, action: 'Change photo' | 'Add photo'): Promise<{ dialog: Locator; field: Locator }> {
  await card.getByRole('button', { name: action, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Project photo' });
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole('group', { name: 'Project photo' });
  await expect(field).toBeVisible();
  return { dialog, field };
}

/** The card's preview ("Dashboard banner") holds the saved photo, loaded; no editing control on the card. */
async function expectPreview(card: Locator): Promise<void> {
  await expect(card.getByText('Dashboard banner').first()).toBeVisible({ timeout: 30_000 });
  const img = card.locator('figure').first().locator('img.ui-photo-whole');
  await expect(img).toHaveAttribute('src', /\/image/);
  await expect(img).toHaveAttribute('data-loaded', '', { timeout: 30_000 });
  await expect(card.getByRole('button', { name: 'Change photo', exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await expect(card.locator('input[type="file"]')).toHaveCount(0);
}

test('the portfolio banner shows one active project at a time, steps through all of them, and opens one', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/', { waitUntil: 'networkidle' });
  const banner = portfolioBanner(page);
  await expect(banner).toBeVisible({ timeout: 30_000 });
  // One dot per project, and no play or pause button (product owner, 16 Dec 2026).
  await expect(banner.getByRole('group', { name: 'Project photos' }).getByRole('button')).toHaveCount(ACTIVE.length + 2);
  await expect(banner.getByRole('button', { name: /pause|play/i })).toHaveCount(0);
  const seen: string[] = [];
  for (let i = 0; i < ACTIVE.length; i++) {
    await expect(shownProject(page)).toHaveCount(1);
    const text = (await shownProject(page).textContent()) ?? '';
    const p = ACTIVE.find((a) => text.startsWith(a.code));
    expect(p, text).toBeDefined();
    seen.push(p?.code ?? '');
    // A project with a photo shows it whole; one without shows the brand surface (no img).
    await expect(banner.locator('img.ui-photo-whole')).toHaveCount(p?.photo ? 1 : 0, { timeout: 30_000 });
    await banner.getByRole('button', { name: 'Next project' }).click();
  }
  expect(seen.sort()).toEqual(ACTIVE.map((a) => a.code).sort());
  // The pending project (Harbour Gate) is never shown.
  await expect(banner.getByText('Harbour Gate')).toHaveCount(0);
  await expect(page.getByTestId('dashboard-log')).toHaveText('Shop Drawings');

  while (!((await shownProject(page).textContent()) ?? '').startsWith('i125')) await banner.getByRole('button', { name: 'Next project' }).click();
  await shownProject(page).click();
  await expect(page).toHaveURL(/\/projects\/i125(\?|$)/);
  await expect(page.getByRole('heading', { level: 1, name: 'Marina Heights' })).toBeVisible({ timeout: 30_000 });
});

test('one project picked in the portfolio Project picker fills the banner alone and stays (D44)', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(portfolioBanner(page)).toBeVisible({ timeout: 30_000 });

  await selectProject(page, 'i128');
  await expect(page).toHaveURL(/[?&]projectIds?=/);
  // Only that project's photo: its name is the page heading, its code in the pill; no stepping, no other project.
  const h1 = page.getByRole('heading', { level: 1, name: 'Tower Residences' });
  await expect(h1).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next project' })).toHaveCount(0);
  const banner = page.locator('header.ui-photo-banner', { has: h1 });
  await expect(banner).toHaveAttribute('data-photo', '');
  await expect(banner.locator('.ui-photo-pill__code')).toHaveText('i128');
  await expect(banner.locator('img')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByTestId('kpi-total')).toContainText('Tower Residences');

  // Back to All projects: the moving banner returns.
  await selectProject(page, 'All projects');
  await expect(portfolioBanner(page)).toBeVisible({ timeout: 30_000 });
  await expect(shownProject(page)).toHaveCount(1);
});

test('the project dashboard opens with the photo banner and keeps the facts strip', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/projects/i128', { waitUntil: 'networkidle' });
  const h1 = page.getByRole('heading', { level: 1, name: 'Tower Residences' });
  await expect(h1).toBeVisible({ timeout: 30_000 });
  const banner = page.locator('header.ui-photo-banner', { has: h1 });
  await expect(banner).toHaveAttribute('data-photo', '');
  await expect(banner.locator('.ui-photo-pill__code')).toHaveText('i128');
  await expect(banner).toContainText('Shop Drawings register');

  const facts = page.getByRole('region', { name: 'Project facts' });
  await expect(facts).toBeVisible();
  await expect(facts.getByTestId('kpi-total')).toContainText('Latest submittals');
  await expect(facts.getByTestId('kpi-total-value')).toHaveText(/^\d[\d,]*$/, { timeout: 30_000 });
  await expect(facts.getByTestId('dashboard-log')).toHaveText('Shop Drawings');
  for (const label of ['Review days', 'Rejection target', 'Excel saved · UTC']) await expect(facts).toContainText(label);
});

test('an admin adds a photo in the editor; Save closes it with "Photo saved", Cancel discards a removal (D50)', async ({ page }) => {
  await loginAs(page, 'admin');
  let card = await openPhotoCard(page, 'i121');
  // Read-only until the editor is opened: a sentence, the Add photo button, no file input.
  await expect(card.getByText('This project has no photo yet.')).toBeVisible();
  await expect(card.locator('input[type="file"]')).toHaveCount(0);

  let { dialog, field } = await openEditor(page, card, 'Add photo');
  await expect(field.getByRole('button', { name: 'Choose photo' })).toBeVisible();
  await field.locator('input[type="file"]').setInputFiles({ name: 'site.png', mimeType: 'image/png', buffer: PNG_1X1 });
  // The draft shows in the editor's crops; nothing is saved yet.
  await expect(field.getByText('Dashboard banner')).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText('This project has no photo yet.')).toBeAttached();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Photo saved' })).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toHaveCount(0);
  await expectPreview(card);

  // Remove in the editor, then Cancel: the draft is dropped and nothing is sent (still there after a reload).
  ({ dialog, field } = await openEditor(page, card, 'Change photo'));
  await field.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog.getByText('The photo will be removed when you save.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expectPreview(card);
  await page.reload({ waitUntil: 'networkidle' });
  card = page.getByRole('region', { name: 'Project photo', exact: true });
  await expectPreview(card);

  // Remove, then Save: gone for good.
  ({ dialog, field } = await openEditor(page, card, 'Change photo'));
  await field.getByRole('button', { name: 'Remove' }).click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Photo removed' })).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText('This project has no photo yet.')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Add photo', exact: true })).toBeVisible();
});

test('a text file renamed .png is refused on Save with the server sentence; the editor stays open', async ({ page }) => {
  await loginAs(page, 'admin');
  const card = await openPhotoCard(page, 'i121');
  const { dialog, field } = await openEditor(page, card, 'Add photo');
  // The browser reports image/png from the name; the server reads the bytes and refuses them (415) when Save sends it.
  await field.locator('input[type="file"]').setInputFiles({
    name: 'notes.png',
    mimeType: 'image/png',
    buffer: Buffer.from('These are site notes, not a photo.\n', 'utf8'),
  });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('The photo must be a JPG, PNG or WebP image.', { timeout: 30_000 });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Photo saved' })).toHaveCount(0);

  // Cancel: nothing was saved.
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText('This project has no photo yet.')).toBeVisible();
});

test('an engineer sees no photo upload control', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/projects/i128', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Tower Residences' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Choose photo|Replace|Change photo|Add photo/ })).toHaveCount(0);

  // Project settings are admin only: no photo field there either.
  await page.goto('/projects/i128/settings', { waitUntil: 'networkidle' });
  await expect(page.getByText('Only administrators can manage projects.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('group', { name: 'Project photo' })).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
});
