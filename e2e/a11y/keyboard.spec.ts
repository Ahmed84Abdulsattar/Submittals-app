import type { Locator, Page } from '@playwright/test';
import { ACCOUNTS, expect, expectTableLoaded, test } from '../helpers';
import { focusIndicator, motionAnimations } from './focus';

/**
 * Keyboard-only path (WCAG 2.1.1, 2.4.1, 2.4.3, 2.4.7): sign-in -> dashboard -> register -> drawer and back, with a
 * visible focus indicator at every Tab stop; and reduced motion (2.3.3): no movement animations when the user asks
 * for less motion. No mouse is used in the path tests.
 */
test.use({ viewport: { width: 1440, height: 900 } });

const MAX_TABS = 120;

/**
 * Presses Tab until `target` has focus; every stop on the way must show a focus indicator (logged in `stops`). A Tab past
 * the last element leaves the page for the browser's own toolbar (the document body is active): that stop is logged as
 * "wrap" and not checked.
 */
async function tabTo(page: Page, target: Locator, stops: string[]): Promise<void> {
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab');
    const focus = await focusIndicator(page);
    const wrapped = focus.description.startsWith('(body');
    stops.push(`${wrapped ? 'wrap' : focus.visible ? 'ok  ' : 'NONE'} ${focus.description}`);
    if (!wrapped) expect.soft(focus.visible, `focus indicator on ${focus.description}`).toBe(true);
    if (await target.evaluate((el) => el === document.activeElement || el.contains(document.activeElement))) return;
  }
  throw new Error(`Tab never reached the target within ${MAX_TABS} stops`);
}

test.describe('keyboard only', () => {
  test.use({ reducedMotion: 'reduce' });

  test('sign-in -> dashboard -> register -> drawer -> back, focus visible at every stop', async ({ page }, info) => {
    const stops: string[] = [];
    await page.goto('/login', { waitUntil: 'networkidle' });
    await tabTo(page, page.getByLabel('Email'), stops);
    await page.keyboard.type(ACCOUNTS.engineer.email);
    await tabTo(page, page.getByLabel(/^Password/), stops);
    await page.keyboard.type(ACCOUNTS.engineer.password);
    await tabTo(page, page.getByRole('button', { name: /sign in|log in/i }), stops);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 30_000 });

    // (The first Tab after sign-in is checked on its own below; this path just goes on to the Register link.)
    await tabTo(page, page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Register', exact: true }), stops);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/submittals/);
    await expectTableLoaded(page);

    const firstRow = page.locator('tbody').getByRole('row').first();
    await tabTo(page, firstRow, stops);
    await page.keyboard.press('Enter');
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect.poll(() => drawer.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    // Focus stays inside the open drawer (focus trap) for a full lap of Tab presses.
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      expect.soft(await drawer.evaluate((el) => el.contains(document.activeElement)), `Tab ${i + 1} stays in the drawer`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => firstRow.evaluate((el) => el === document.activeElement || el.contains(document.activeElement))).toBe(true);
    await info.attach('tab-stops.txt', { body: stops.join('\n'), contentType: 'text/plain' });
  });

  test('on a page load the skip link is the first Tab stop, is shown, and moves focus to the main content', async ({ page }) => {
    await signInByKeyboard(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => document.getElementById('main')?.contains(document.activeElement) ?? false)).toBe(true);
  });

  test('after sign-in the next Tab starts at the top of the new page (skip link); the stop after a side-panel link is logged', async ({ page }, info) => {
    // A11Y-F1 (25 Nov 2026; fixed on 26 Nov in shared/layout/focus-start.ts): after sign-in, focus used to stay
    // where the Sign in button was, so the first Tab landed on the Log switch, past the skip link and the side panel.
    await signInByKeyboard(page);
    await page.keyboard.press('Tab');
    const afterSignIn = (await focusIndicator(page)).description;
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Register', exact: true }).press('Enter');
    await expect(page).toHaveURL(/\/submittals/);
    await page.keyboard.press('Tab');
    const afterLink = (await focusIndicator(page)).description;
    await info.attach('first-tab-after-route-change.txt', { body: `after sign-in: ${afterSignIn}\nafter Register link: ${afterLink}`, contentType: 'text/plain' });
    expect(afterSignIn, 'first Tab after sign-in').toMatch(/Skip to main content/);
  });
});

/** Signs in with the keyboard only (Enter submits the form) and waits for the Portfolio dashboard. */
async function signInByKeyboard(page: Page): Promise<void> {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(ACCOUNTS.engineer.email);
  await page.getByLabel(/^Password/).fill(ACCOUNTS.engineer.password);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 30_000 });
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no movement animation on the dashboard, the register drawer or the upload panel', async ({ page }, info) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByLabel('Email').fill(ACCOUNTS.admin.email);
    await page.getByLabel(/^Password/).fill(ACCOUNTS.admin.password);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 30_000 });
    const found: string[] = [];
    found.push(...(await motionAnimations(page)).map((a) => `dashboard: ${a}`));

    await page.goto('/submittals');
    await expectTableLoaded(page);
    await page.locator('tbody').getByRole('row').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    found.push(...(await motionAnimations(page)).map((a) => `drawer: ${a}`));
    await page.keyboard.press('Escape');

    await page.goto('/import', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Upload Excel' }).click();
    await expect(page.getByRole('dialog', { name: 'Upload Excel' })).toBeVisible();
    found.push(...(await motionAnimations(page)).map((a) => `upload panel: ${a}`));
    await info.attach('motion-under-reduce.txt', { body: found.join('\n') || '(none)', contentType: 'text/plain' });
    expect(found).toEqual([]);
  });

  test('the html root reports reduced motion to the app (media query matches)', async ({ page }) => {
    await page.goto('/login');
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  });
});
