import { chooseOption, ACCOUNT_MENU, expect, loginAs, openFilters, expectTableLoaded, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce' });

test.describe('side panel (wide screen)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const path of ['/submittals', '/']) {
    test(`the side panel stays in view while ${path} scrolls`, async ({ page }) => {
      await loginAs(page, 'admin');
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const link = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Register', exact: true });
      await expect(link).toBeInViewport();
    });
  }

  test('collapse state persists after a reload (innovo.nav cookie)', async ({ page, context }) => {
    await loginAs(page, 'admin');
    const collapse = page.getByRole('button', { name: 'Collapse navigation' });
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await collapse.click();
    await expect(page.getByRole('button', { name: 'Expand navigation' })).toHaveAttribute('aria-expanded', 'false');
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name === 'innovo.nav')?.value).toBe('collapsed');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Expand navigation' })).toBeVisible();

    await page.getByRole('button', { name: 'Expand navigation' }).click();
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Collapse navigation' })).toBeVisible();
  });

  test('the [ key toggles the side panel', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/submittals', { waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Collapse navigation' })).toBeVisible();
    await page.locator('main').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('[');
    await expect(page.getByRole('button', { name: 'Expand navigation' })).toBeVisible();
    await page.keyboard.press('[');
    await expect(page.getByRole('button', { name: 'Collapse navigation' })).toBeVisible();
  });

  test('the user menu in the panel footer offers change password and sign out', async ({ page }) => {
    await loginAs(page, 'tm');
    await page.getByRole('button', { name: ACCOUNT_MENU }).click();
    await expect(page.getByRole('link', { name: 'Change password' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  });
});

test.describe('collapsed rail (wide screen)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('every nav icon is visible inside the 72 px rail; clicking Register navigates and marks it active', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.getByRole('button', { name: 'Collapse navigation' }).click();
    await expect(page.getByRole('button', { name: 'Expand navigation' })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Main' });
    const links = nav.getByRole('link');
    const n = await links.count();
    expect(n).toBeGreaterThanOrEqual(7); // 6 links plus Users for the admin
    for (let i = 0; i < n; i++) {
      const link = links.nth(i);
      await expect(link).toBeVisible();
      const box = (await link.boundingBox()) ?? { x: -1, y: 0, width: 0, height: 0 };
      expect(box.width, 'link has a box').toBeGreaterThan(20);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(72 + 1);
      // The icon (svg) is shown, not clipped away.
      const icon = link.locator('svg').first();
      await expect(icon).toBeVisible();
      const ib = (await icon.boundingBox()) ?? { x: 999, y: 0, width: 0, height: 0 };
      expect(ib.x + ib.width).toBeLessThanOrEqual(72 + 1);
    }

    await nav.getByRole('link', { name: 'Register', exact: true }).click();
    await expect(page).toHaveURL(/\/submittals/);
    await expect(nav.getByRole('link', { name: 'Register', exact: true })).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('shows the menu button and opens the navigation drawer', async ({ page }) => {
    await loginAs(page, 'admin');
    const menu = page.getByRole('button', { name: 'Open menu' });
    await expect(menu).toBeVisible();
    await expect(page.getByRole('button', { name: 'Collapse navigation' })).toHaveCount(0);
    await menu.click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Register' })).toBeVisible();
  });
});

test.describe('dashboard donut', () => {
  test.use({ viewport: { width: 1440, height: 1600 } });

  test('slices have distinct colours and carry status letters', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/projects/i128', { waitUntil: 'networkidle' });
    const slices = page.locator('svg g[mask] path[stroke-width]');
    await expect(slices.first()).toBeAttached({ timeout: 30_000 });
    const count = await slices.count();
    expect(count).toBeGreaterThanOrEqual(3);
    const strokes = await slices.evaluateAll((els) => els.map((e) => e.getAttribute('stroke') ?? ''));
    expect(strokes.every((s) => s !== '' && s !== 'none')).toBe(true);
    expect(new Set(strokes).size).toBe(strokes.length);
    // Letters (A, B, C, D, E, TR, UR, NS) are drawn on the ring and listed with their meaning in the accessible name.
    const letters = await page.locator('svg g[mask] ~ text').allTextContents();
    for (const l of letters) expect(l).toMatch(/^(A|B|C|D|E|TR|UR|NS)$/);
    const chip = page.getByRole('img', { name: /^(UR|A|B|C|D|E|TR|NS), / }).or(page.locator('[aria-label^="UR, "], [title^="UR, "]'));
    await expect(chip.first()).toBeAttached();
  });
});

test.describe('filter chips', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a panel filter becomes a chip; removing it updates the URL', async ({ page }) => {
    await loginAs(page, 'engineer');
    // D49: /submittals opens on All projects; the status list merges the codes of every project in view.
    await page.goto('/submittals', { waitUntil: 'networkidle' });
    await expectTableLoaded(page);
    await expect(page.getByRole('main').getByRole('combobox', { name: 'Project', exact: true })).toHaveAttribute('data-value', '');
    await expect(page.getByRole('button', { name: /^Filters/ })).toHaveAttribute('aria-expanded', 'false');

    await openFilters(page);
    await chooseOption(page.getByLabel('Status', { exact: true }), 'A');
    await expect(page).toHaveURL(/status=A/);
    const chips = page.getByRole('list', { name: 'Active filters' });
    await expect(chips).toBeVisible();
    await chips.getByRole('button', { name: /^Remove filter Status/ }).click();
    await expect(page).not.toHaveURL(/status=/);
    await expect(chips).toHaveCount(0);
  });

  test('a link with panel filters opens the panel; Clear filters removes all chips', async ({ page }) => {
    await loginAs(page, 'engineer');
    // D49: no ?project= means All projects; Clear filters leaves the project choice alone.
    await page.goto('/submittals?status=A', { waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /^Filters/ })).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('list', { name: 'Active filters' }).getByRole('button', { name: 'Clear filters' }).click();
    await expect(page).not.toHaveURL(/status=/);
    await expect(page).not.toHaveURL(/[?&]project=/);
    await expect(page.getByRole('main').getByRole('combobox', { name: 'Project', exact: true })).toHaveAttribute('data-value', '');
  });
});
