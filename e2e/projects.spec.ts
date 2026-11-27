import { expect, loginAs, projectCard, projectCards, test } from './helpers';

/**
 * D47 Projects page as large cards: a list "All projects", one card (list item) per project with its cover (photo, or
 * the brand-ring tile with the code), status, code, name and the log's file and count; the name is the card's link.
 * Seed: i128 Tower Residences, i125 Marina Heights, i150 Harbour Gate (pending) have photos; i121 Palm Court has none.
 */
test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });

const SEED = [
  { code: 'i128', name: 'Tower Residences', status: 'Active', photo: true },
  { code: 'i125', name: 'Marina Heights', status: 'Active', photo: true },
  { code: 'i121', name: 'Palm Court', status: 'Active', photo: false },
  { code: 'i150', name: 'Harbour Gate', status: 'Pending', photo: true },
] as const;

test('every project is a card with its cover, status, code and name; there is no table', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await expect(projectCards(page)).toHaveCount(SEED.length, { timeout: 30_000 });
  await expect(page.getByRole('main').getByRole('table')).toHaveCount(0);
  for (const p of SEED) {
    const card = projectCard(page, p.code);
    await expect(card).toBeVisible();
    await expect(card.getByRole('link')).toHaveCount(1);
    await expect(card.getByRole('link')).toHaveText(p.name);
    await expect(card).toContainText(p.status);
    // The facts under the cover: the log in view (Shop Drawings by default) and its submittals.
    await expect(card).toContainText('Submittals');
    const cover = card.locator('.ui-project-cover');
    await expect(cover).toHaveCount(1);
    if (p.photo) await expect(cover).toHaveAttribute('data-photo', '', { timeout: 30_000 });
    else {
      await expect(cover).not.toHaveAttribute('data-photo');
      await expect(cover.locator('img')).toHaveCount(0);
      await expect(cover.locator('.ui-project-cover__code')).toHaveText(p.code);
    }
  }
});

test('three cards per row at 1440 px', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await expect(projectCards(page)).toHaveCount(SEED.length, { timeout: 30_000 });
  const tops = await projectCards(page).evaluateAll((items) => items.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops.slice(0, 3)).size).toBe(1);
  expect(tops[3]).toBeGreaterThan(tops[0] ?? 0);
});

test('a card opens its project page; the back link returns to All projects', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await projectCard(page, 'i125').getByRole('link').click();
  await expect(page).toHaveURL(/\/projects\/i125\/settings$/);
  await page.getByRole('link', { name: 'All projects' }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(projectCards(page)).toHaveCount(SEED.length, { timeout: 30_000 });
});

test('an engineer has no Projects page', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await expect(page.getByText('Only administrators can manage projects.')).toBeVisible({ timeout: 30_000 });
  await expect(projectCards(page)).toHaveCount(0);
});
