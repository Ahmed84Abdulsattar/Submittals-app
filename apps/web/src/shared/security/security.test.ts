// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildCsp, createNonce } from './csp';
import { HSTS_VALUE, PAGE_HEADERS_SOURCE, STATIC_SECURITY_HEADERS } from './headers';
import { decideRequest, MOCK_WORKER_PATH, pageSecurityHeaders } from './page-security';
import { checkRuntimeConfig } from './runtime-check';
import { apiConnectOrigins, apiProxyTarget, assertBuildConfig, WebConfigError } from './web-env';

const directive = (csp: string, name: string) => csp.split('; ').find((d) => d.split(' ')[0] === name);

describe('Content Security Policy (D58)', () => {
  const production = buildCsp({ nonce: 'abc', development: false, upgradeInsecureRequests: true });

  it('has no unsafe-eval and no inline script in production; scripts need the nonce', () => {
    expect(production).not.toContain('unsafe-eval');
    expect(directive(production, 'script-src')).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(directive(production, 'style-src')).toBe("style-src 'self' 'nonce-abc'");
    // React style props only; never a <style> element without the nonce.
    expect(directive(production, 'style-src-attr')).toBe("style-src-attr 'unsafe-inline'");
  });

  it('forbids framing, plugins and foreign form targets', () => {
    expect(directive(production, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(production, 'object-src')).toBe("object-src 'none'");
    expect(directive(production, 'form-action')).toBe("form-action 'self'");
    expect(directive(production, 'base-uri')).toBe("base-uri 'self'");
    expect(directive(production, 'upgrade-insecure-requests')).toBe('upgrade-insecure-requests');
  });

  it('adds what next dev needs in development only, and no upgrade on plain http', () => {
    const dev = buildCsp({ nonce: 'n', development: true, upgradeInsecureRequests: false });
    expect(directive(dev, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(dev, 'style-src')).toBe("style-src 'self' 'unsafe-inline'");
    expect(dev).not.toContain('upgrade-insecure-requests');
  });

  it('allows an absolute API origin for connect-src only when one is configured', () => {
    const csp = buildCsp({ nonce: 'n', development: false, upgradeInsecureRequests: false, connectOrigins: ['https://api.example.test'] });
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' https://api.example.test");
    expect(apiConnectOrigins({ NEXT_PUBLIC_API_BASE_URL: '/api' })).toEqual([]);
    expect(apiConnectOrigins({ NEXT_PUBLIC_API_BASE_URL: 'https://api.example.test/api' })).toEqual(['https://api.example.test']);
  });

  it('creates a different 128-bit nonce each time', () => {
    const a = createNonce();
    expect(a).not.toBe(createNonce());
    expect(Buffer.from(a, 'base64')).toHaveLength(16);
  });
});

describe('static and per-request headers', () => {
  const byKey = Object.fromEntries(STATIC_SECURITY_HEADERS.map((h) => [h.key, h.value]));

  it('sends nosniff, a referrer policy, a deny-all permissions policy and no framing', () => {
    expect(byKey['X-Content-Type-Options']).toBe('nosniff');
    expect(byKey['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(byKey['Permissions-Policy']).toContain('camera=()');
    expect(byKey['Permissions-Policy']).toContain('geolocation=()');
    expect(byKey['X-Frame-Options']).toBe('DENY');
  });

  it('puts them on pages and assets, never on /api answers (the API sends its own, security review F2)', () => {
    // next.config `source` patterns are anchored path-to-regexp; this group is a plain regular expression.
    const covers = (path: string) => new RegExp(`^${PAGE_HEADERS_SOURCE}$`).test(path);
    expect(covers('/')).toBe(true);
    expect(covers('/login')).toBe(true);
    expect(covers('/_next/static/chunks/a.js')).toBe(true);
    expect(covers('/api/me')).toBe(false);
    expect(covers('/api/auth/login')).toBe(false);
  });

  it('adds HSTS only when the site is served over HTTPS', () => {
    expect(pageSecurityHeaders('n', { WEB_ENFORCE_HTTPS: 'true' })['Strict-Transport-Security']).toBe(HSTS_VALUE);
    expect(pageSecurityHeaders('n', {})['Strict-Transport-Security']).toBeUndefined();
    expect(pageSecurityHeaders('n', {})['Content-Security-Policy']).toContain("'nonce-n'");
  });

  it('hides source maps in production and the mock worker in a live build', () => {
    expect(decideRequest('/_next/static/chunks/a.js.map', { NODE_ENV: 'production' })).toBe('not-found');
    expect(decideRequest('/_next/static/chunks/a.js.map', { NODE_ENV: 'development' })).toBe('page');
    expect(decideRequest(MOCK_WORKER_PATH, { NEXT_PUBLIC_API_MODE: 'live' })).toBe('not-found');
    expect(decideRequest(MOCK_WORKER_PATH, { NEXT_PUBLIC_API_MODE: 'mock' })).toBe('page');
    expect(decideRequest('/submittals', { NODE_ENV: 'production', NEXT_PUBLIC_API_MODE: 'live' })).toBe('page');
  });
});

describe('web settings', () => {
  it('refuses a release build that is not live (the mock is never shipped)', () => {
    expect(() => assertBuildConfig({ INNOVO_RELEASE_BUILD: 'true' })).toThrow(WebConfigError);
    expect(() => assertBuildConfig({ INNOVO_RELEASE_BUILD: 'true', NEXT_PUBLIC_API_MODE: 'mock' })).toThrow(/must be live/);
    expect(() => assertBuildConfig({ INNOVO_RELEASE_BUILD: 'true', NEXT_PUBLIC_API_MODE: 'live' })).not.toThrow();
    // Even the demo flag cannot turn the release image into a mock build.
    expect(() => assertBuildConfig({ INNOVO_RELEASE_BUILD: 'true', NEXT_PUBLIC_API_MODE: 'mock', ALLOW_DEMO_BUILD: '1' })).toThrow();
  });

  it('fails any production build that is not live, unless ALLOW_DEMO_BUILD=1 says it is a demo / e2e build', () => {
    const production = { NODE_ENV: 'production' };
    expect(() => assertBuildConfig(production)).toThrow(/ALLOW_DEMO_BUILD=1/);
    expect(() => assertBuildConfig({ ...production, NEXT_PUBLIC_API_MODE: 'mock' })).toThrow(WebConfigError);
    expect(() => assertBuildConfig({ ...production, NEXT_PUBLIC_API_MODE: 'mock', ALLOW_DEMO_BUILD: '1' })).not.toThrow();
    expect(() => assertBuildConfig({ ...production, NEXT_PUBLIC_API_MODE: 'mock', ALLOW_DEMO_BUILD: 'true' })).not.toThrow();
    expect(() => assertBuildConfig({ ...production, NEXT_PUBLIC_API_MODE: 'live' })).not.toThrow();
  });

  it('rejects an API base URL that is neither a path nor http(s)', () => {
    expect(() => assertBuildConfig({ NEXT_PUBLIC_API_BASE_URL: 'javascript:alert(1)' })).toThrow(WebConfigError);
    expect(() => assertBuildConfig({ NEXT_PUBLIC_API_BASE_URL: '/api' })).not.toThrow();
  });

  it('reads API_PROXY_TARGET at run time: dev default, required in production, http(s) without credentials', () => {
    expect(apiProxyTarget({}).href).toBe('http://localhost:4000/');
    expect(apiProxyTarget({ API_PROXY_TARGET: 'http://innovo-api' }).origin).toBe('http://innovo-api');
    expect(() => apiProxyTarget({ NODE_ENV: 'production' })).toThrow(/required in production/);
    expect(() => apiProxyTarget({ API_PROXY_TARGET: 'ftp://x' })).toThrow(WebConfigError);
    expect(() => apiProxyTarget({ API_PROXY_TARGET: 'http://u:p@api' })).toThrow(/credentials/);
  });

  it('stops a live production server without an API target at start-up, not a mock one', () => {
    expect(() => checkRuntimeConfig({ NODE_ENV: 'production', NEXT_PUBLIC_API_MODE: 'live' })).toThrow(WebConfigError);
    expect(() => checkRuntimeConfig({ NODE_ENV: 'production', NEXT_PUBLIC_API_MODE: 'mock' })).not.toThrow();
  });
});
