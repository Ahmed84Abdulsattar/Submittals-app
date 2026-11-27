import type { Locator, Page } from '@playwright/test';
import { expect, loginAs, logout, submitLogin, test } from './helpers';

test.setTimeout(60_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

async function openNewUserForm(page: Page) {
  await page.goto('/users');
  await page.getByRole('button', { name: /new user|add user|create user/i }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fillUser(dialog: Locator, name: string, email: string) {
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByRole('button', { name: /create/i }).click();
}

test.describe('admin creates users (ADR-0013)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'admin');
  });

  test('an e-mail outside @innovogroup.com is refused', async ({ page }) => {
    const dialog = await openNewUserForm(page);
    await fillUser(dialog, 'Outside Person', 'someone@gmail.com');
    await expect(dialog.getByText(/E-mail must end with/)).toBeVisible();
    await expect(dialog.getByTestId('temporary-password')).toHaveCount(0);
  });

  test('a valid user gets a one-time password and must change it at first login', async ({ page }) => {
    const email = 'new.engineer@innovogroup.com';
    const dialog = await openNewUserForm(page);
    await fillUser(dialog, 'New Engineer', email);

    const password = (await dialog.getByTestId('temporary-password').innerText()).trim();
    // D61: 20 characters from the API's alphabet (no 0 / O / 1 / l / I), at least one lower, upper, digit and special.
    expect(password).toMatch(/^[A-Za-z2-9!@#$%^&*\-_=+]{20}$/);
    for (const kind of [/[a-z]/, /[A-Z]/, /[2-9]/, /[!@#$%^&*\-_=+]/]) expect(password).toMatch(kind);
    page.once('dialog', (native) => void native.accept());
    await dialog.getByRole('button', { name: 'I have saved the password' }).click();
    // Not copied: the app asks before closing (in-page prompt or native confirm).
    const anyway = page.getByRole('button', { name: /close anyway/i });
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
    await expect(page.getByRole('cell', { name: email })).toBeVisible();
    // The password is shown once only: it is gone after closing.
    await expect(page.getByText(password)).toHaveCount(0);

    await logout(page);
    await page.goto('/login');
    await submitLogin(page, email, password);
    await expect(page).toHaveURL(/change-password/);

    // Meets D61: 12+ characters, letter, digit, special; not common; no part of the e-mail name ("new", "engineer").
    const next = 'Copper-Harbour-2026#';
    await page.getByLabel('Current password').fill(password);
    await page.getByLabel(/^New password/).fill(next);
    await page.getByLabel('Confirm new password').fill(next);
    await page.getByRole('button', { name: /change password|save/i }).click();
    await expect(page).not.toHaveURL(/change-password|login/, { timeout: 30_000 });
    await expect(page.getByRole('main')).toBeVisible();

    // The temporary password no longer works; the new one does.
    await logout(page);
    await page.goto('/login');
    await submitLogin(page, email, password);
    await expect(page).toHaveURL(/\/login/);
    await submitLogin(page, email, next);
    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  });
});
