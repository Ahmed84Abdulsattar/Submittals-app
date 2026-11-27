import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * The owner's "can someone get at the database from the browser's dev tools?" (D59; penetration test, D63). What a user can see
 * in dev tools is the page, the JS the server hands out, the cookies JS can read and browser storage. None of it may
 * hold a database address, a login, a secret or a source map. (The API side: every route refuses an anonymous call,
 * apps/api/test/security/access-control.int.test.ts; PostgreSQL itself is never published and refuses a non-app login,
 * apps/api/test/security/database-direct.int.test.ts.)
 */
/** Production server only (next start, production CSP): the main e2e config runs the dev server and skips this file. */
test.skip(process.env['SECURITY_E2E'] !== '1', 'run with e2e/security/playwright.security.config.ts');
const STATIC = join(process.cwd(), 'apps', 'web', '.next', 'static');
const SECRET_PATTERNS: readonly RegExp[] = [
  /postgres(ql)?:\/\/[^\s"'`]+/i,
  /\bDATABASE_URL\b/,
  /\bSESSION_SECRET\b|\bCSRF_SECRET\b|\bSHAREPOINT_(CLIENT_SECRET|TOKEN_KEY)\b/,
  /AccountKey=|SharedAccessSignature=|DefaultEndpointsProtocol=/,
  /-----BEGIN (RSA |EC )?PRIVATE KEY-----/,
  /\binnovo_(api|worker|migrator)\b/,
  /\.postgres\.database\.azure\.com|:5432\b/,
  /\$argon2id\$/,
];

function jsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? jsFiles(full) : full.endsWith('.js') || full.endsWith('.map') ? [full] : [];
  });
}

/** Secret values of the local .env (never in CI): none may appear in the bundle, whatever its variable name. */
function localSecretValues(): string[] {
  const file = join(process.cwd(), '.env');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => /^\s*([A-Z0-9_]+)\s*=\s*"?([^"#\r\n]*)"?/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null && /SECRET|PASSWORD|KEY|DATABASE_URL|TOKEN/.test(m[1] ?? '') && (m[2] ?? '').trim().length >= 8)
    .map((m) => (m[2] ?? '').trim());
}

test('the JS the server hands out holds no database address, login, secret, key or source map', () => {
  const files = jsFiles(STATIC);
  test.skip(files.length === 0, 'no build in apps/web/.next');
  expect(files.filter((f) => f.endsWith('.map'))).toEqual([]);
  const secrets = localSecretValues();
  const hits: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const pattern of SECRET_PATTERNS) if (pattern.test(text)) hits.push(`${file}: ${String(pattern)}`);
    for (const value of secrets) if (text.includes(value)) hits.push(`${file}: a value of .env`);
  }
  expect(hits).toEqual([]);
});

test('the pages, the scripts they load, browser storage and readable cookies hold no secret; source maps are 404', async ({ page, request }) => {
  const loaded: string[] = [];
  page.on('response', (res) => {
    if (res.url().includes('/_next/static/') && res.url().endsWith('.js')) loaded.push(res.url());
  });
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  const html = await page.content();
  for (const pattern of SECRET_PATTERNS) expect(html, String(pattern)).not.toMatch(pattern);
  expect(loaded.length).toBeGreaterThan(0);
  for (const url of loaded) {
    const body = await (await request.get(url)).text();
    for (const pattern of SECRET_PATTERNS) expect(body, `${url} ${String(pattern)}`).not.toMatch(pattern);
    expect((await request.get(`${url}.map`)).status(), `${url}.map`).toBe(404);
  }
  const exposed = await page.evaluate(() => ({
    cookies: document.cookie,
    local: JSON.stringify({ ...window.localStorage }),
    session: JSON.stringify({ ...window.sessionStorage }),
    env: JSON.stringify((globalThis as unknown as { process?: { env?: unknown } }).process?.env ?? {}),
  }));
  expect(exposed.cookies).not.toMatch(/innovo_session/);
  for (const value of Object.values(exposed)) for (const pattern of SECRET_PATTERNS) expect(value).not.toMatch(pattern);
});

test('server-only files are not served: .env, source, configs, Next server bundles', async ({ request }) => {
  for (const path of ['/.env', '/.env.local', '/.env.example', '/package.json', '/next.config.ts', '/_next/server/app/page.js', '/src/proxy.ts', '/.git/config', '/apps/api/.env', '/_next/static/../../.env']) {
    const res = await request.get(path, { maxRedirects: 0 });
    const body = await res.text();
    expect([301, 302, 307, 308, 404], path).toContain(res.status());
    expect(body, path).not.toMatch(/DATABASE_URL|SESSION_SECRET|"dependencies"|\[core\]/);
  }
});
