import type { Locator, Page } from '@playwright/test';
import { ACCOUNTS, expect, loginAs, logout, submitLogin, test } from './helpers';

test.setTimeout(60_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

/*
 * D61 (show / hide password) and D61b (strong password: at least 12 characters, a letter, a digit, a special character,
 * not a common password). Confirmed with the frontend on 25 Nov: the eye is a button outside the <label> ("Show password" /
 * "Hide password", aria-pressed); the checklist is a list named "Password requirements" whose items carry data-met and an
 * sr-only " (met)" / " (not met)"; a refused password's error starts with "The password needs: " + the unmet rules in lower
 * case. The common-password check runs in the browser too (checkPassword in contracts); the API answers 422
 * PASSWORD_TOO_WEAK with the same sentence (backend, 25 Nov).
 */
const RULES = {
  length: 'At least 12 characters',
  letter: 'A letter',
  digit: 'A digit',
  special: 'A special character',
  common: 'Not a common password',
  emailName: 'Not your e-mail name',
  different: 'Different from your current password',
} as const;
type Rule = keyof typeof RULES;

const checklist = (page: Page): Locator => page.getByRole('list', { name: 'Password requirements' });

async function isMet(item: Locator): Promise<boolean> {
  const flag = await item.getAttribute('data-met');
  if (flag !== null) return flag === 'true';
  return !/not met/i.test(await item.innerText());
}

async function expectRules(page: Page, expected: Partial<Record<Rule, boolean>>): Promise<void> {
  for (const [rule, met] of Object.entries(expected) as [Rule, boolean][]) {
    const item = checklist(page).getByRole('listitem').filter({ hasText: RULES[rule] });
    await expect(item).toHaveCount(1);
    await expect.poll(() => isMet(item), { message: `${RULES[rule]} is ${met ? 'met' : 'not met'}` }).toBe(met);
  }
}

/** The eye of one field toggles its type password -> text -> password; the typed value stays. */
async function expectEyeToggles(page: Page, field: Locator, eye: Locator): Promise<void> {
  await field.fill('Secret-Value-1');
  await expect(field).toHaveAttribute('type', 'password');
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await expect(eye).toHaveAccessibleName('Show password');
  await eye.click();
  await expect(field).toHaveAttribute('type', 'text');
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  await expect(eye).toHaveAccessibleName('Hide password');
  await expect(field).toHaveValue('Secret-Value-1');
  await eye.click();
  await expect(field).toHaveAttribute('type', 'password');
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
}

test('sign-in: the eye shows and hides the password, and signing in still works (D61)', async ({ page }) => {
  await page.goto('/login');
  const field = page.getByLabel(/^Password/);
  await expect(field).toHaveCount(1);
  await expectEyeToggles(page, field, page.getByRole('button', { name: /^(Show|Hide) password$/ }));
  // Signing in with the field revealed works too.
  await page.getByRole('button', { name: 'Show password' }).click();
  await submitLogin(page, ACCOUNTS.viewer.email, ACCOUNTS.viewer.password);
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
});

test.describe('change password (D61b)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'viewer');
    await page.goto('/change-password');
    await expect(page.getByLabel('Current password')).toBeVisible();
  });

  test('every password field has its own eye', async ({ page }) => {
    const eyes = page.getByRole('main').getByRole('button', { name: /^(Show|Hide) password$/ });
    await expect(eyes).toHaveCount(3);
    const fields = [page.getByLabel('Current password'), page.getByLabel(/^New password/), page.getByLabel('Confirm new password')];
    for (const [i, field] of fields.entries()) await expectEyeToggles(page, field, eyes.nth(i));
  });

  test('a weak password is refused and the unmet rules are stated; a strong one is accepted', async ({ page }) => {
    const next = page.getByLabel(/^New password/);
    await page.getByLabel('Current password').fill(ACCOUNTS.viewer.password);

    // The checklist follows the typing.
    await next.fill('abcdefgh');
    await expectRules(page, { length: false, letter: true, digit: false, special: false });
    await page.getByLabel('Confirm new password').fill('abcdefgh');
    await page.getByRole('button', { name: /save password|change password/i }).click();
    await expect(page).toHaveURL(/\/change-password/);
    await expect(next).toHaveAttribute('aria-invalid', 'true');
    await expect(next).toHaveAccessibleDescription(/The password needs: at least 12 characters, a digit, a special character/);

    // A strong one meets every rule and is saved.
    // Not "viewer" (the e-mail name rule) and not common.
    const strong = 'Strong-Lantern-2026#';
    await next.fill(strong);
    await expectRules(page, { length: true, letter: true, digit: true, special: true, common: true, emailName: true, different: true });
    await page.getByLabel('Confirm new password').fill(strong);
    await page.getByRole('button', { name: /save password|change password/i }).click();
    await expect(page.getByText('Password changed').first()).toBeVisible({ timeout: 30_000 });

    // The new password signs in; the old one no longer does. The change-password page is a bare page (no side panel
    // with the Account menu), so sign out from the app shell.
    await page.goto('/');
    await logout(page);
    await submitLogin(page, ACCOUNTS.viewer.email, ACCOUNTS.viewer.password);
    await expect(page).toHaveURL(/\/login/);
    // Next.js also renders a route announcer with role="alert" after the navigation; look at the form's alert only.
    await expect(page.getByRole('alert').and(page.locator(':not(#__next-route-announcer__)'))).toBeVisible();
    await page.goto('/login');
    await submitLogin(page, ACCOUNTS.viewer.email, strong);
    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  });

  // Each meets the character rules (12+, letter, digit, special) and breaks exactly one of the other rules.
  const REFUSED = [
    { name: 'a common password', password: 'Password123!', rule: 'common', needs: 'not a common password' },
    { name: 'the e-mail name', password: 'Viewer-Strong-2026#', rule: 'emailName', needs: 'not your e-mail name' },
    { name: 'the current password', password: ACCOUNTS.viewer.password, rule: 'different', needs: 'different from your current password' },
  ] as const;

  for (const refused of REFUSED) {
    test(`${refused.name} is refused even when it meets the character rules`, async ({ page }) => {
      const next = page.getByLabel(/^New password/);
      await page.getByLabel('Current password').fill(ACCOUNTS.viewer.password);
      await next.fill(refused.password);
      await expectRules(page, { length: true, letter: true, digit: true, special: true, [refused.rule]: false });
      await page.getByLabel('Confirm new password').fill(refused.password);
      await page.getByRole('button', { name: /save password|change password/i }).click();
      await expect(page).toHaveURL(/\/change-password/);
      await expect(next).toHaveAttribute('aria-invalid', 'true');
      await expect(next).toHaveAccessibleDescription(new RegExp(`The password needs: .*${refused.needs}`, 'i'));
    });
  }
});
