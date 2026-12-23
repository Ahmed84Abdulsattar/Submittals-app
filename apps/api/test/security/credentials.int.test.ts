import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NEW_PASSWORD } from '../http/test-app';
import type { Hit } from './attack-client';
import { startWorld, type World } from './world';

/**
 * OWASP A07 Identification and authentication failures, A04 Insecure design (resource limits): the lockout counts
 * parallel attempts, a password change rotates the session, a slid session re-issues its cookies, the sign-in rate
 * limit counts every spelling of the path, and a log upload is cut at the importer's limit. The rate limit is lowered
 * for this file only (LIMIT below); the test that exhausts it runs last.
 */
const LIMIT = 60;
const MB = 1024 * 1024;
type Problem = { code?: unknown; detail?: unknown; errors?: { code?: unknown }[] } | null;

const sessionCookieLine = (hit: Hit): string | undefined => hit.setCookies.find((c) => c.startsWith('innovo_session='));

describe('credentials and sessions (A07)', () => {
  let world: World;

  beforeAll(async () => {
    world = await startWorld({ LOGIN_RATE_LIMIT_PER_IP: String(LIMIT) });
  }, 300_000);
  afterAll(async () => {
    await world?.close();
  });

  it('counts parallel wrong passwords on one account: at most 5 answer 401, the rest 423', async () => {
    const target = await world.newUser('VIEWER', [world.ids.p1]);
    const attempts = Array.from({ length: 20 }, (_, i) => world.anonymous(`burst-${i}`).login(target.email, `Wrong-password-${i}!`));
    const statuses = (await Promise.all(attempts)).map((hit) => hit.status);
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(5);
    expect(statuses.filter((s) => s !== 401 && s !== 423)).toEqual([]);
    const row = await world.db.prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(row.failedLoginCount).toBeGreaterThanOrEqual(5);
    expect(row.lockedUntil?.getTime() ?? 0).toBeGreaterThan(Date.now());
  });

  it('answers parallel wrong passwords for an address without an account exactly like an account: 5 times 401, then 423', async () => {
    // The per-address lock makes them take turns although there is no account row to lock (no enumeration by answer).
    const attempts = Array.from({ length: 20 }, (_, i) => world.anonymous(`ghost-${i}`).login('nobody-in-parallel@innovogroup.com', `Wrong-password-${i}!`));
    const statuses = (await Promise.all(attempts)).map((hit) => hit.status);
    expect(statuses.filter((s) => s === 401).length).toBe(5);
    expect(statuses.filter((s) => s !== 401 && s !== 423)).toEqual([]);
  });

  it('a password change ends the session that made it and signs the caller in with a new token', async () => {
    const created = await world.newUser('ENGINEER', [world.ids.p1]);
    const before = created.client.clone('before-change');
    const changed = await created.client.post('/auth/change-password', { currentPassword: NEW_PASSWORD, newPassword: 'Rotated-strong-pass-42!' });
    expect(changed.status).toBe(204);
    expect(sessionCookieLine(changed)).toBeDefined();
    expect(created.client.cookies.get('innovo_session')).not.toBe(before.cookies.get('innovo_session'));
    expect((await before.get('/me')).status).toBe(401);
    expect((await created.client.get('/me')).status).toBe(200);
    expect((await created.client.post('/issues', { type: 'CONCERN', title: 'after rotation' })).status).toBe(201);
  });

  it('re-issues the session cookies with the remaining lifetime when the session slides', async () => {
    const created = await world.newUser('VIEWER', [world.ids.p1]);
    const where = { user: { email: created.email }, revokedAt: null };
    const fresh = await created.client.get('/me');
    expect(sessionCookieLine(fresh)).toBeUndefined();
    await world.db.prisma.session.updateMany({ where, data: { lastSeenAt: new Date(Date.now() - 5 * 60_000) } });
    const slid = await created.client.get('/me');
    expect(slid.status).toBe(200);
    const line = sessionCookieLine(slid) ?? '';
    expect(line).toMatch(/HttpOnly/i);
    const maxAge = Number(/Max-Age=(\d+)/i.exec(line)?.[1]);
    const session = await world.db.prisma.session.findFirstOrThrow({ where });
    expect(Math.abs(maxAge * 1000 - (session.expiresAt.getTime() - Date.now()))).toBeLessThan(5_000);
    expect(slid.setCookies.some((c) => c.startsWith('innovo_csrf='))).toBe(true);
  });

  it('cuts a log upload at the importer limit (15 MB), not at the general upload limit', async () => {
    const bytes = Buffer.alloc(16 * MB);
    bytes.set([0x50, 0x4b, 0x03, 0x04]);
    const hit = await world.as.engineer.upload('/imports/analyse', [{ name: 'big.xlsx', bytes }]);
    expect(hit.status).toBe(422);
    expect(String((hit.json as Problem)?.detail)).toContain('upload limit');
  });

  it('routes are case-sensitive, and every spelling of the sign-in path counts against the address (runs last)', async () => {
    const other = await world.anonymous().post('/auth/LOGIN', { email: 'admin@innovogroup.com', password: NEW_PASSWORD });
    expect(other.status).toBe(404);
    expect(other.setCookies).toEqual([]);
    let limited: Hit | undefined;
    for (let i = 0; i < LIMIT + 5 && limited === undefined; i++) {
      const hit = await world.anonymous().post('/auth/Login', { email: `spray${i}@innovogroup.com`, password: 'Wrong-password-1!' });
      if (hit.status === 429) limited = hit;
    }
    expect(limited?.status).toBe(429);
    expect((await world.anonymous().login('admin@innovogroup.com', NEW_PASSWORD)).status).toBe(429);
  });
});
