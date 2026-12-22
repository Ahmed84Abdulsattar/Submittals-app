import { expect, test, type Cookie, type Page } from '@playwright/test';
import { HEALTH_PATHS, smokeEnv } from './smoke-env';

/**
 * Production smoke (D58): a short, read-only check of a deployed instance after every deploy. Runs against SMOKE_BASE_URL
 * as the smoke user from SMOKE_USER_EMAIL / SMOKE_USER_PASSWORD: a read-only VIEWER who is a member of exactly one smoke
 * project (least privilege; the suite fails if the account has more). Skips when none of them is set (so the regular
 * `pnpm test:e2e` never runs it) and fails when only some are set (e2e/smoke/smoke-env.ts). Nothing is created, changed or deleted: one sign-in, page loads, sign out.
 * Run: `pnpm exec playwright test -c e2e/smoke/playwright.smoke.config.ts` (see e2e/README.md, "Production smoke").
 */
const env = smokeEnv();

test.skip(env === null, 'SMOKE_BASE_URL, SMOKE_USER_EMAIL and SMOKE_USER_PASSWORD are not set');
test.describe.configure({ mode: 'serial' });
test.setTimeout(60_000);

test.describe('health', () => {
  test('liveness answers 200 with status ok', async ({ request }) => {
    const response = await request.get(HEALTH_PATHS.live);
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok' });
    // API hardening (configure-app.ts): presence, not exact values.
    const headers = response.headers();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy'] ?? '').toContain("frame-ancestors 'none'");
    expect(headers['cache-control'] ?? '').toContain('no-store');
    expect(headers['x-request-id'], 'x-request-id').toBeTruthy();
    expect(headers['x-powered-by'], 'X-Powered-By leaks the server').toBeUndefined();
  });

  test('the web container answers its own health check', async ({ request }) => {
    const response = await request.get(HEALTH_PATHS.web);
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok' });
  });

  test('the API docs are not served in production', async ({ request }) => {
    for (const path of ['/api/docs', '/api/docs/openapi.json']) expect((await request.get(path)).status(), path).toBe(404);
  });

  test('readiness answers 200 (database and storage reachable)', async ({ request }) => {
    const response = await request.get(HEALTH_PATHS.ready);
    // 503 problem+json "Not ready: database." / "storage." / "shutting down." otherwise.
    expect(response.status(), await response.text()).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok' });
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
  });
});

test('the sign-in page loads over the deployed URL with the security headers', async ({ page }) => {
  const response = await page.goto('/login');
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  // D58 web hardening: presence and "contains", not exact values, so a tuned policy does not fail the deploy.
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options'], 'X-Frame-Options').toBeTruthy();
  expect(headers['referrer-policy'], 'Referrer-Policy').toBeTruthy();
  expect(headers['permissions-policy'] ?? '', 'Permissions-Policy').toContain('camera=()');
  expect(headers['x-powered-by'], 'X-Powered-By leaks the server').toBeUndefined();
  const csp = headers['content-security-policy'] ?? '';
  for (const part of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "'nonce-"]) expect(csp, `CSP ${part}`).toContain(part);
  const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] ?? '';
  expect(scriptSrc, 'script-src has no unsafe-eval / unsafe-inline').not.toMatch(/'unsafe-(eval|inline)'/);
  // A fresh nonce per response.
  const again = (await page.request.get('/login')).headers()['content-security-policy'] ?? '';
  expect(nonceOf(again)).not.toBe(nonceOf(csp));
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByLabel(/^Password/)).toBeVisible();
});

test('over https the sign-in page sends HSTS once and upgrades insecure requests', async ({ page, baseURL }) => {
  // HSTS is only sent (ingress, WEB_ENFORCE_HTTPS) over https; a plain-http staging URL skips this check.
  test.skip(baseURL?.startsWith('https://') !== true, 'the deployed URL is plain http');
  const headers = (await page.request.get('/login')).headers();
  const hsts = headers['strict-transport-security'] ?? '';
  expect(hsts, 'Strict-Transport-Security').toMatch(/max-age=\d+/);
  // Sent once (ingress or proxy.ts, not both): a duplicate shows up as two max-age values in the merged header.
  expect(hsts.match(/max-age=/g) ?? [], 'HSTS sent once').toHaveLength(1);
  expect(headers['content-security-policy'] ?? '').toContain('upgrade-insecure-requests');
});

test.describe('signed in as the smoke viewer (read only)', () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('signs in', async () => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(env?.email ?? '');
    await page.getByLabel(/^Password/).fill(env?.password ?? '');
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
    // A smoke user that still has to change the password would land on /change-password: the smoke account must not.
    await expect(page).not.toHaveURL(/\/change-password/);
    await expect(page.getByRole('main')).toBeVisible();
    // API responses with private data: nosniff and never cached.
    const me = await page.request.get(HEALTH_PATHS.me);
    expect(me.status()).toBe(200);
    expect(me.headers()['x-content-type-options']).toBe('nosniff');
    expect(me.headers()['cache-control'] ?? '').toContain('no-store');
    // Least privilege: a VIEWER of one project, never an admin (a leaked smoke secret must not open the whole portfolio).
    const caller = (await me.json()) as { role?: string; projectIds?: unknown[] };
    expect(caller.role, 'the smoke user is a VIEWER').toBe('VIEWER');
    expect(caller.projectIds ?? [], 'the smoke user sees exactly one project').toHaveLength(1);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
    const session = await cookie(page, SESSION_COOKIE);
    expect(session, 'session cookie').toBeDefined();
    expect(session?.httpOnly, 'session cookie is HttpOnly').toBe(true);
    expect(session?.sameSite, 'session cookie is SameSite=Strict').toBe('Strict');
    const csrf = await cookie(page, CSRF_COOKIE);
    expect(csrf, 'CSRF cookie').toBeDefined();
    expect(csrf?.httpOnly, 'the CSRF cookie is readable by the page').toBe(false);
  });

  test('over https the session cookie is Secure with the __Host- prefix', async () => {
    // Cookie names: __Host-innovo_session / __Host-innovo_csrf when Secure (production), innovo_* otherwise.
    test.skip(env?.baseUrl.startsWith('https://') !== true, 'the deployed URL is plain http');
    const session = await cookie(page, SESSION_COOKIE);
    expect(session?.secure, 'session cookie is Secure').toBe(true);
    expect(session?.name, 'session cookie has the __Host- prefix').toMatch(/^__Host-/);
    expect(session?.path, '__Host- cookie path').toBe('/');
  });

  test('the dashboard loads with figures (or the empty state before the first import)', async () => {
    await page.goto('/');
    const figures = page.getByTestId('kpi-total-value').first();
    const empty = page.getByRole('heading', { name: 'No data yet' });
    await expect(figures.or(empty).first()).toHaveText(/^(\d[\d,]*|No data yet)$/, { timeout: 30_000 });
    await expect(page.getByRole('alert').filter({ hasText: /error|failed|could not/i })).toHaveCount(0);
  });

  test('the register loads with its row count', async () => {
    await page.goto('/submittals');
    await expect(page.getByTestId('register-total')).toHaveText(/^[\d,]+ submittals?$/, { timeout: 30_000 });
  });

  test('a project page loads', async () => {
    const code = await smokeProjectCode(page);
    await page.goto(`/projects/${encodeURIComponent(code)}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('region', { name: 'Project facts' }).getByTestId('kpi-total-value')).toHaveText(/^\d[\d,]*$/, {
      timeout: 30_000,
    });
  });

  test('signs out', async () => {
    await page.goto('/');
    await page.getByRole('button', { name: /account menu$/ }).click(); // same name as ACCOUNT_MENU in e2e/helpers.ts
    await page.getByRole('menuitem', { name: /sign out|log out/i }).or(page.getByRole('button', { name: /sign out|log out/i })).first().click();
    await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
    expect(await cookie(page, SESSION_COOKIE), 'the session cookie is cleared').toBeUndefined();
    // The session is gone: a protected page sends us back to the sign-in page.
    await page.goto('/submittals');
    await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
  });
});

const SESSION_COOKIE = /^(__Host-)?innovo_session$/;
const CSRF_COOKIE = /^(__Host-)?innovo_csrf$/;

async function cookie(page: Page, name: RegExp): Promise<Cookie | undefined> {
  return (await page.context().cookies()).find((c) => name.test(c.name) && c.value !== '');
}

const nonceOf = (csp: string): string | null => /'nonce-([^']+)'/.exec(csp)?.[1] ?? null;

/** The code of the smoke user's one project (GET /api/projects); SMOKE_PROJECT_CODE, when set, must be that project. */
async function smokeProjectCode(page: Page): Promise<string> {
  const response = await page.request.get(HEALTH_PATHS.projects);
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: { code: string }[] };
  expect(items.map((p) => p.code), 'the smoke user sees exactly one project').toHaveLength(1);
  const code = items[0]?.code ?? '';
  if (env?.projectCode != null) expect(code, 'SMOKE_PROJECT_CODE is the smoke project').toBe(env.projectCode);
  return code;
}
