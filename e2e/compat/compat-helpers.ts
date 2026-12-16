import type { Locator, Page } from '@playwright/test';
import { expect } from '../helpers';

/**
 * Below the `lg` breakpoint (1024 px; phones and the 768 px tablet) the side panel is a drawer behind the top bar's
 * "Open menu" button (UX v2, `top-bar.tsx` is `lg:hidden`). Decided by what is on screen, not by a width constant.
 */
export const hasMenuDrawer = (page: Page): Promise<boolean> => page.getByRole('button', { name: 'Open menu' }).isVisible();

/**
 * WebKit reports a cancelled fetch as "Fetch API cannot load <url> due to access control checks". Next.js cancels its
 * own React Server Component prefetches (`?_rsc=`) when a navigation starts, so on WebKit these surface as uncaught errors
 * with no effect for the user (26 Nov 2026). The same happens to the app's own `/api/` requests that TanStack Query
 * cancels when a screen no longer needs them (30 Nov 2026, iPad register test, 1 run in 7): the app handles them as
 * cancelled (`shared/api/abort.ts`, COMPAT-F2), WebKit still reports the cancellation. A same-origin request cannot fail
 * a real access-control check, so only these two same-origin forms (`?_rsc=` prefetches and `/api/` requests on the test
 * server) are ignored; any other fetch failure, and every HTTP error, still fails the test. Playwright splits that
 * message at its first colon (the one of "http:"), so the error's name and message are matched together.
 */
const WEBKIT_CANCELLED_PREFETCH =
  /^Fetch API cannot load http:? ?\/+localhost:\d+\/(?:[^\s?]*\?_rsc=\S+|api\/\S+) due to access control checks\.$/;

/** Uncaught page errors (any engine); console noise differs per browser, so only real exceptions are collected. */
export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    const text = `${error.name}: ${error.message}`;
    if (!WEBKIT_CANCELLED_PREFETCH.test(text) && !WEBKIT_CANCELLED_PREFETCH.test(error.message)) errors.push(text);
  });
  return errors;
}

/** The place that holds the side-panel items: the rail on wide screens, the menu drawer below 1024 px. */
export async function sidePanel(page: Page): Promise<Locator> {
  if (!(await hasMenuDrawer(page))) return page.locator('body');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  return drawer;
}

/** Relative luminance (WCAG) of the computed background of <body>; dark themes are well below 0.2. */
export function bodyLuminance(page: Page): Promise<number> {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.color = getComputedStyle(document.body).backgroundColor;
    document.body.append(probe);
    const parts = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? ['255', '255', '255']).slice(0, 3).map(Number);
    probe.remove();
    const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
    const [r = 1, g = 1, b = 1] = parts.map(lin);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  });
}

/**
 * Opens the account menu (foot of the side panel / menu drawer), clicks its theme switch and waits for
 * `<html data-theme>`; the menu and a drawer left open are closed.
 */
export async function switchTheme(page: Page, to: 'dark' | 'light'): Promise<void> {
  const scope = await sidePanel(page);
  await scope.getByRole('button', { name: /account menu$/ }).click(); // same name as ACCOUNT_MENU in e2e/helpers.ts
  await scope.getByRole('button', { name: to === 'dark' ? 'Switch to dark theme' : 'Switch to light theme' }).click();
  await page.keyboard.press('Escape');
  if (to === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  else await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  if ((await page.getByRole('dialog').count()) > 0) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
}
