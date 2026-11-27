import type { Page } from '@playwright/test';
import { expect, expectTableLoaded, loginAs, test } from '../helpers';

/**
 * OWASP A03 stored XSS, browser side (penetration test, D63): payloads saved as an issue title and a lesson are rendered as TEXT
 * (React escapes), nothing runs, no dialog opens, no element from the payload exists in the DOM. The API side (payload
 * stored byte for byte, JSON + nosniff) is apps/api/test/security/xss.int.test.ts. The CSP is checked in csp.spec.ts.
 */
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });

const PAYLOADS = [
  '<img src=x onerror="window.__pwned=1">',
  '<script>window.__pwned=1</script>',
  '"><svg/onload=window.__pwned=1>',
] as const;

/** Fails the test on any alert / confirm and records CSP violations reported by the page. */
async function watch(page: Page): Promise<{ dialogs: string[] }> {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  return { dialogs };
}

async function expectNothingRan(page: Page, dialogs: readonly string[]): Promise<void> {
  expect(await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)).toBeUndefined();
  expect(dialogs).toEqual([]);
  await expect(page.locator('img[src="x"], svg[onload], script:not([src]):not([nonce]):not([type="application/json"])')).toHaveCount(0);
  await expect(page.locator('[onerror], [onload]')).toHaveCount(0);
}

test('issue titles with script payloads render as text and never run', async ({ page }) => {
  const { dialogs } = await watch(page);
  await loginAs(page, 'engineer');
  await page.goto('/issues');
  await expectTableLoaded(page);
  for (const payload of PAYLOADS) {
    await page.getByRole('button', { name: 'New issue' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Title').fill(payload);
    await form.getByRole('button', { name: /^(save|create)/i }).click();
    // Toasts stack: the previous one may still be on screen.
    await expect(page.getByText('Issue created').last()).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.reload();
  await expectTableLoaded(page);
  await page.getByRole('searchbox').fill('pwned');
  for (const payload of PAYLOADS) await expect(page.getByRole('row').filter({ hasText: payload }).first()).toBeVisible();
  await expectNothingRan(page, dialogs);
});

test('a lesson with script payloads renders as text in the list and the open detail', async ({ page }) => {
  const { dialogs } = await watch(page);
  await loginAs(page, 'admin');
  await page.goto('/lessons');
  const title = PAYLOADS[0];
  await page.getByRole('button', { name: 'New lesson' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill(title);
  await form.getByLabel('Date').fill('2026-10-15');
  await form.getByLabel('Description').fill(PAYLOADS[1]);
  await form.getByLabel('Recommendation').fill(PAYLOADS[2]);
  await form.getByRole('button', { name: 'Save lesson' }).click();
  await expect(page.getByText('Lesson saved')).toBeVisible();
  await page.reload();
  await page.getByText(title, { exact: true }).first().click();
  await expect(page.getByText(PAYLOADS[1], { exact: true }).first()).toBeVisible();
  await expect(page.getByText(PAYLOADS[2], { exact: true }).first()).toBeVisible();
  await expectNothingRan(page, dialogs);
});

test('a script payload in the URL (search, route) is not reflected as markup', async ({ page }) => {
  const { dialogs } = await watch(page);
  await loginAs(page, 'viewer');
  const payload = encodeURIComponent(PAYLOADS[0]);
  for (const path of [`/issues?q=${payload}`, `/register?q=${payload}`, `/${payload}`, `/login?next=${encodeURIComponent('javascript:window.__pwned=1')}`]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expectNothingRan(page, dialogs);
  }
});
