import { ACCOUNTS, expect, loginAs, logout, openRow, submitLogin, test, type AccountKey } from './helpers';

test.setTimeout(60_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

test('without a session every page leads to the login form', async ({ page }) => {
  await page.goto('/submittals');
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('a wrong password is refused with an error and stays on the form', async ({ page }) => {
  await page.goto('/login');
  await submitLogin(page, ACCOUNTS.admin.email, 'not-the-password');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

for (const who of ['admin', 'tm', 'engineer', 'viewer'] as const satisfies readonly AccountKey[]) {
  test(`${who} can log in, sees the own name and can log out`, async ({ page }) => {
    await loginAs(page, who);
    await expect(page.getByText(ACCOUNTS[who].name).first()).toBeVisible();
    await logout(page);
    await page.goto('/submittals');
    await expect(page).toHaveURL(/\/login/);
  });
}

test.describe('the viewer has read access only', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'viewer');
  });

  test('no Users entry in the navigation and no user list on /users', async ({ page }) => {
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
    await page.goto('/users');
    await expect(page.getByRole('button', { name: /new user|add user|create user/i })).toHaveCount(0);
  });

  test('no closing on the progress page or the Month-end page', async ({ page }) => {
    await page.goto('/progress');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('button', { name: /re-close/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /review and close|month-end/i })).toHaveCount(0);
    await page.goto('/month-end');
    await expect(page.getByText('Only administrators close months')).toBeVisible();
    await expect(page.getByRole('button', { name: /confirm and close/i })).toHaveCount(0);
  });

  test('no Approve, upload or Correct field actions', async ({ page }) => {
    // Nothing to do on Import: no menu entry, and the address explains itself with the way to the dashboard.
    await expect(page.getByRole('link', { name: 'Import', exact: true })).toHaveCount(0);
    await page.goto('/import');
    await expect(page.getByText('Nothing to do here for you')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the dashboard' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload Excel' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await page.goto('/submittals');
    await openRow(page, /.+/);
    await expect(page.getByRole('button', { name: /^Correct field: / })).toHaveCount(0);
  });
});
