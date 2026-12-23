import { NEW_PASSWORD } from '../http/test-app';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Hit } from './attack-client';
import { startWorld, type World } from './world';

/**
 * OWASP A01 (CSRF), A07 Identification and authentication failures (penetration test, D63): CSRF token and Origin checks, session
 * fixation, cookie flags, logout / password-change / disable invalidation, idle and 12 h absolute expiry, sign-in rate
 * limit (429) and lockout without account enumeration. The rate limit is lowered for this file only (LIMIT below).
 */
const LIMIT = 80;
const EVIL = 'https://evil.example';
type Problem = { code?: unknown; errors?: { code?: unknown }[] } | null;
/** The most specific code: a guard's rule code (errors[0].code, e.g. CSRF_TOKEN_INVALID under FORBIDDEN), else the problem code. */
const problemCode = (hit: Hit): unknown => (hit.json as Problem)?.errors?.[0]?.code ?? (hit.json as Problem)?.code;
const topCode = (hit: Hit): unknown => (hit.json as Problem)?.code;
const sessionCookieOf = (hit: Hit): string | undefined =>
  hit.setCookies.map((c) => /^innovo_session=([^;]*)/.exec(c)?.[1]).find((v) => v !== undefined && v !== '');

describe('CSRF, sessions and brute force (A01, A07)', () => {
  let world: World;
  const issues = () => world.db.prisma.issue.count();

  beforeAll(async () => {
    world = await startWorld({ LOGIN_RATE_LIMIT_PER_IP: String(LIMIT) });
  }, 300_000);
  afterAll(async () => {
    await world?.close();
  });

  it('refuses a write with no, a wrong or another session\'s CSRF token, and a header without the cookie (403)', async () => {
    const { engineer, outsider } = world.as;
    const count = await issues();
    const body = { type: 'CONCERN', title: 'csrf' };
    const tries = [
      await engineer.post('/issues', body, { csrf: null }),
      await engineer.post('/issues', body, { csrf: 'forged-token' }),
      await engineer.post('/issues', body, { csrf: outsider.cookies.get('innovo_csrf') ?? '' }),
      await engineer.post('/issues', body, { headers: { cookie: `innovo_session=${engineer.cookies.get('innovo_session') ?? ''}` } }),
    ];
    for (const hit of tries) {
      expect(hit.status).toBe(403);
      expect(topCode(hit)).toBe('FORBIDDEN');
      expect(problemCode(hit)).toBe('CSRF_TOKEN_INVALID');
    }
    expect(await issues()).toBe(count);
    expect((await engineer.post('/issues', body)).status).toBe(201);
  });

  it('refuses a write from a foreign Origin even with a valid token, sign-in included; sends no CORS grant', async () => {
    const { engineer } = world.as;
    const write = await engineer.post('/issues', { type: 'CONCERN', title: 'origin' }, { headers: { origin: EVIL } });
    expect(write.status).toBe(403);
    expect(problemCode(write)).toBe('ORIGIN_NOT_ALLOWED');
    const login = await world.anonymous().login('admin@innovogroup.com', NEW_PASSWORD, { headers: { origin: EVIL } });
    expect(login.status).toBe(403);
    expect(login.setCookies).toEqual([]);
    const read = await engineer.get('/me', { headers: { origin: EVIL } });
    expect(read.headers['access-control-allow-origin']).toBeUndefined();
    const preflight = await engineer.send('post', '/issues', { headers: { origin: EVIL, 'access-control-request-method': 'POST' } });
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('sets the session cookie HttpOnly + SameSite=Strict, the CSRF cookie SameSite=Strict and readable, both Path=/', async () => {
    const created = await world.newUser('VIEWER', [world.ids.p1]);
    const login = await world.anonymous().login(created.email, NEW_PASSWORD);
    const session = login.setCookies.find((c) => c.startsWith('innovo_session='));
    const csrf = login.setCookies.find((c) => c.startsWith('innovo_csrf='));
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Strict/i);
    expect(session).toMatch(/Path=\//);
    expect(session).not.toMatch(/Domain=/i);
    expect(csrf).toMatch(/SameSite=Strict/i);
    expect(csrf).not.toMatch(/HttpOnly/i);
    // The token is 256 random bits; production adds Secure and the __Host- prefix (common/http/hardening.http.test.ts).
    expect(sessionCookieOf(login)?.length).toBeGreaterThanOrEqual(43);
  });

  it('never adopts a planted session id (fixation) and gives every sign-in a new token', async () => {
    const created = await world.newUser('VIEWER', [world.ids.p1]);
    const browser = world.anonymous();
    browser.cookies.set('innovo_session', 'attacker-chosen-session-id-0123456789abcdefghij');
    const first = await browser.login(created.email, NEW_PASSWORD);
    const t1 = sessionCookieOf(first);
    expect(t1).toBeDefined();
    expect(t1).not.toBe('attacker-chosen-session-id-0123456789abcdefghij');
    const planted = world.anonymous();
    planted.cookies.set('innovo_session', 'attacker-chosen-session-id-0123456789abcdefghij');
    expect((await planted.get('/me')).status).toBe(401);
    const second = await browser.login(created.email, NEW_PASSWORD);
    expect(sessionCookieOf(second)).not.toBe(t1);
    expect(await world.db.prisma.session.count({ where: { tokenHash: 'attacker-chosen-session-id-0123456789abcdefghij' } })).toBe(0);
  });

  it('ends the session on logout, and other sessions on password change, disable and admin reset', async () => {
    const created = await world.newUser('ENGINEER', [world.ids.p1]);
    const stolen = created.client.clone('stolen');
    await created.client.post('/auth/logout');
    expect((await stolen.get('/me')).status).toBe(401);

    const a = world.anonymous('tab-a');
    const b = world.anonymous('tab-b');
    await a.login(created.email, NEW_PASSWORD);
    await b.login(created.email, NEW_PASSWORD);
    const changed = await a.post('/auth/change-password', { currentPassword: NEW_PASSWORD, newPassword: 'Another-strong-pass-42!' });
    expect(changed.status).toBeLessThan(300);
    expect((await b.get('/me')).status).toBe(401);
    expect((await a.get('/me')).status).toBe(200);

    await world.as.admin.post(`/users/${created.id}/reset-password`);
    expect((await a.get('/me')).status).toBe(401);
    const victim = await world.newUser('VIEWER', [world.ids.p1]);
    await world.as.admin.patch(`/users/${victim.id}`, { status: 'DISABLED' });
    expect((await victim.client.get('/me')).status).toBe(401);
  });

  it('ends a session after the idle time and 12 h after sign-in however active, and activity never extends past it', async () => {
    const created = await world.newUser('VIEWER', [world.ids.p1]);
    const where = { user: { email: created.email }, revokedAt: null };
    const hours = (h: number) => new Date(Date.now() - h * 3_600_000);
    await world.db.prisma.session.updateMany({ where, data: { createdAt: hours(11.9), lastSeenAt: hours(1) } });
    expect((await created.client.get('/me')).status).toBe(200);
    const touched = await world.db.prisma.session.findFirstOrThrow({ where });
    expect(touched.expiresAt.getTime()).toBeLessThanOrEqual(touched.createdAt.getTime() + 12 * 3_600_000);
    await world.db.prisma.session.updateMany({ where, data: { createdAt: hours(12.01) } });
    expect((await created.client.get('/me')).status).toBe(401);

    const idle = await world.newUser('VIEWER', [world.ids.p1]);
    await world.db.prisma.session.updateMany({ where: { user: { email: idle.email } }, data: { expiresAt: hours(0.01) } });
    expect((await idle.client.get('/me')).status).toBe(401);
  });

  it('refuses a weak new password (D61) with 422 PASSWORD_TOO_WEAK and keeps the session and the old password', async () => {
    const created = await world.newUser('VIEWER', [world.ids.p1]);
    const weak = ['Ab1!', 'abcdefghijklmn', '123456789012!', 'Abcdefghijk12', NEW_PASSWORD];
    for (const newPassword of weak) {
      const hit = await created.client.post('/auth/change-password', { currentPassword: NEW_PASSWORD, newPassword });
      expect(`${hit.status} ${String(topCode(hit))}`, newPassword).toBe('422 PASSWORD_TOO_WEAK');
    }
    expect((await created.client.get('/me')).status).toBe(200);
    expect((await world.anonymous().login(created.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('locks after 5 failures and answers a known and an unknown e-mail the same way (no enumeration)', async () => {
    const known = await world.newUser('VIEWER', [world.ids.p1]);
    const shape = (hit: Hit) => `${hit.status} ${String(problemCode(hit))} ${String((hit.json as { detail?: unknown }).detail)}`;
    // The two addresses take turns, so a slow moment of a shared runner hits both; the first try of each is a warm-up and
    // the middle value of the next three is compared (four 20-40 ms samples made the mean flaky in CI).
    const a = { out: [] as string[], times: [] as number[] };
    const b = { out: [] as string[], times: [] as number[] };
    for (let i = 0; i < 7; i++) {
      for (const [email, into] of [[known.email, a], ['nobody-here@innovogroup.com', b]] as const) {
        const hit = await world.anonymous().login(email, `Wrong-password-${i}!`);
        into.out.push(shape(hit));
        if (i >= 1 && i < 4) into.times.push(hit.ms);
      }
    }
    const median = (times: number[]) => [...times].sort((x, y) => x - y)[Math.floor(times.length / 2)] ?? 0;
    expect(a.out).toEqual(b.out);
    expect(a.out[0]).toMatch(/^401 /);
    expect(a.out[6]).not.toBe(a.out[0]);
    // Right password while locked: still refused.
    expect((await world.anonymous().login(known.email, NEW_PASSWORD)).status).not.toBe(200);
    // An unknown e-mail still compares an argon2 hash (dummy hash): it is not answered measurably faster.
    // Both paths do the same reads and writes; a skipped hash or an extra or missing step on either side would show far
    // beyond a factor of two, runner noise does not. Checked both ways: neither address may be much faster.
    const [knownMs, unknownMs] = [median(a.times), median(b.times)];
    console.info(`[penetration test] login median ms known=${knownMs.toFixed(1)} unknown=${unknownMs.toFixed(1)}`);
    expect(unknownMs).toBeGreaterThan(knownMs * 0.5);
    expect(knownMs).toBeGreaterThan(unknownMs * 0.5);
  });

  it('limits sign-in attempts per address with 429 + Retry-After; a spoofed X-Forwarded-For does not reset it', async () => {
    let limited: Hit | undefined;
    for (let i = 0; i < LIMIT + 5 && limited === undefined; i++) {
      const hit = await world.anonymous().login(`spray${i}@innovogroup.com`, 'Wrong-password-1!');
      if (hit.status === 429) limited = hit;
    }
    expect(limited?.status).toBe(429);
    expect(Number(limited?.headers['retry-after'])).toBeGreaterThan(0);
    const spoofed = await world.anonymous().login('admin@innovogroup.com', NEW_PASSWORD, { headers: { 'x-forwarded-for': '203.0.113.7' } });
    expect(spoofed.status).toBe(429);
    expect(spoofed.setCookies).toEqual([]);
    // Signed-in users keep working: the limit covers only the password routes.
    expect((await world.as.viewer.get('/me')).status).toBe(200);
  });
});
