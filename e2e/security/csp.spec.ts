import { expect, test } from '@playwright/test';

/**
 * The page CSP of the production server (penetration test, D63; D58 hardening): a per-request nonce, no 'unsafe-inline' or
 * 'unsafe-eval' for scripts, no framing, and the browser really blocks an injected inline script and an inline event
 * handler (what a stored XSS would need if React's escaping were ever bypassed).
 */
/** Production server only (next start, production CSP): the main e2e config runs the dev server and skips this file. */
test.skip(process.env['SECURITY_E2E'] !== '1', 'run with e2e/security/playwright.security.config.ts');
const directive = (csp: string, name: string): string => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';

test('every page sends a nonce CSP without unsafe-inline / unsafe-eval scripts, and framing is refused', async ({ request }) => {
  const nonces = new Set<string>();
  for (const path of ['/login', '/', '/issues', '/does-not-exist']) {
    const res = await request.get(path, { maxRedirects: 0 });
    const csp = res.headers()['content-security-policy'] ?? '';
    const script = directive(csp, 'script-src');
    expect(script, path).toMatch(/'nonce-[A-Za-z0-9+/=]{16,}'/);
    expect(script, path).not.toContain("'unsafe-inline'");
    expect(script, path).not.toContain("'unsafe-eval'");
    expect(directive(csp, 'object-src'), path).toBe("object-src 'none'");
    expect(directive(csp, 'frame-ancestors'), path).toBe("frame-ancestors 'none'");
    expect(directive(csp, 'base-uri'), path).toBe("base-uri 'self'");
    expect(res.headers()['x-content-type-options'], path).toBe('nosniff');
    nonces.add(/'nonce-([^']+)'/.exec(script)?.[1] ?? '');
  }
  // A fresh nonce for every response.
  expect(nonces.size).toBe(4);
});

/**
 * Payload markup as a stored or reflected XSS would deliver it: inside the server's HTML (parser-inserted, under the real
 * CSP header of that response) and inserted into the DOM later. Not tested: a <script> element created by code that is
 * already running (e.g. Playwright's evaluate); 'strict-dynamic' trusts what running script creates, and getting there
 * needs script execution first, which is exactly what the checks below deny.
 */
const MARKUP = '<script>window.__parsed=1</script><img src="data:," onload="window.__handler=1" alt=""><a id="pen-js" href="javascript:window.__js=1">x</a>';

test('the browser blocks inline script, inline handlers and javascript: URLs injected into the page HTML and the DOM', async ({ page }) => {
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      void (window as unknown as { reportViolation: (v: string) => Promise<void> }).reportViolation(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  await page.route('**/login', async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    delete headers['content-length'];
    expect(headers['content-security-policy'] ?? '').toContain("'nonce-");
    await route.fulfill({ response, headers, body: (await response.text()).replace('</body>', `${MARKUP}</body>`) });
  });
  await page.goto('/login');
  await page.evaluate((html) => document.body.insertAdjacentHTML('beforeend', html.replace('__handler', '__domHandler')), MARKUP);
  // Both copies are there: the one parsed from the server HTML and the one inserted into the DOM.
  await expect(page.locator('#pen-js')).toHaveCount(2);
  expect(await page.evaluate(() => Array.from(document.scripts).filter((x) => x.textContent?.includes('__parsed')).length)).toBeGreaterThanOrEqual(1);
  await page.locator('#pen-js').first().click();
  await page.waitForTimeout(500);
  const ran = await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    return { parsed: w['__parsed'], handler: w['__handler'], domHandler: w['__domHandler'], js: w['__js'] };
  });
  expect(ran).toEqual({ parsed: undefined, handler: undefined, domHandler: undefined, js: undefined });
  expect(violations.some((v) => v.startsWith('script-src'))).toBe(true);
});

test('the app cannot be framed by another site', async ({ page }) => {
  await page.setContent('<iframe id="f" src="http://localhost:' + (process.env.SECURITY_E2E_PORT ?? '3200') + '/login"></iframe>');
  await page.waitForTimeout(1_500);
  const frame = page.frames().find((f) => f.url().includes('/login'));
  const framedBody = frame ? await frame.evaluate(() => document.body?.innerText ?? '').catch(() => '') : '';
  expect(framedBody).not.toMatch(/sign in/i);
});
