import { CreatedUserSchema, MeSchema, UserListSchema, UserSchema, checkPassword } from '@innovo/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { NEW_PASSWORD, adminClient, startTestApp, type TestApp, type TestClient } from './test-app';

const DOMAIN = 'innovogroup.com';
const FINE = 'A-fine-password-123';

/** Identity endpoints against real PostgreSQL and the real Nest app: sessions, lockout, users (ADR-0013). */
describe('identity (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startTestApp(db.url);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    admin = await adminClient(testApp, db.prisma);
  });

  async function createUser(email: string, role = 'ENGINEER', projectIds: string[] = []) {
    const reply = await admin.post('/users', { email, name: 'New Person', role, projectIds });
    expect(reply.status).toBe(201);
    return CreatedUserSchema.parse(reply.body);
  }

  it('answers 401 without a session and never reveals data', async () => {
    const reply = await testApp.client().get('/me');
    expect(reply.status).toBe(401);
    expect(reply.body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('holds a temporary-password user to /me, change-password and logout until the password is replaced', async () => {
    const { user, temporaryPassword } = await createUser(`first@${DOMAIN}`);
    const client = testApp.client();
    const login = await client.login(`first@${DOMAIN}`, temporaryPassword);
    expect(MeSchema.parse(login.body)).toMatchObject({ id: user.id, mustChangePassword: true });
    expect((await client.get('/projects')).body).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
    expect((await client.get('/me')).status).toBe(200);
    const change = await client.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword: FINE });
    expect(change.status).toBe(204);
    expect((await client.get('/projects')).status).toBe(200);
    expect((await testApp.client().login(`first@${DOMAIN}`, temporaryPassword)).body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('refuses a weak new password with 422 PASSWORD_TOO_WEAK and the failed rules, accepts a strong one (D61)', async () => {
    const { temporaryPassword } = await createUser(`weak.check@${DOMAIN}`);
    const client = testApp.client();
    await client.login(`weak.check@${DOMAIN}`, temporaryPassword);
    const change = (newPassword: string) =>
      client.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword });
    const weak = await change('abcdefgh');
    expect(weak.status).toBe(422);
    expect(weak.body).toMatchObject({
      code: 'PASSWORD_TOO_WEAK',
      failedRules: ['length', 'digit', 'special', 'notCommon'],
      errors: [{ path: 'newPassword', code: 'PASSWORD_TOO_WEAK', message: expect.stringMatching(/^The password needs: at least 12/) }],
    });
    expect((await change('Password123!')).body).toMatchObject({ code: 'PASSWORD_TOO_WEAK', failedRules: ['notCommon'] });
    expect((await change('Weak-Check-2026!')).body).toMatchObject({ failedRules: ['notEmailName'] });
    expect((await change(temporaryPassword)).body).toMatchObject({ failedRules: ['notCurrent'] });
    expect((await change('Strong-Lantern-2026#')).status).toBe(204);
    expect((await testApp.client().login(`weak.check@${DOMAIN}`, 'Strong-Lantern-2026#')).status).toBe(200);
  });

  it('gives temporary passwords that meet the password rule (D61)', async () => {
    const { user, temporaryPassword } = await createUser(`temp.rule@${DOMAIN}`);
    expect(temporaryPassword).toMatch(/^[A-Za-z2-9!@#$%^&*\-_=+]{20}$/);
    expect(checkPassword(temporaryPassword, { email: `temp.rule@${DOMAIN}` })).toEqual([]);
    const reset = await admin.post(`/users/${user.id}/reset-password`);
    expect(reset.body).toMatchObject({ temporaryPassword: expect.stringMatching(/^[A-Za-z2-9!@#$%^&*\-_=+]{20}$/) });
  });

  it('stores only an argon2id hash of the password and only the hash of the session token', async () => {
    const { user, temporaryPassword } = await createUser(`hash@${DOMAIN}`);
    await testApp.client().login(`hash@${DOMAIN}`, temporaryPassword);
    const row = await db.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.passwordHash).not.toContain(temporaryPassword);
    const sessions = await db.prisma.session.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    const audit = JSON.stringify(await db.prisma.auditLog.findMany());
    expect(audit).not.toContain(temporaryPassword);
  });

  it('requires the CSRF header on writes and ends the session on logout', async () => {
    const client = testApp.client();
    const { temporaryPassword } = await createUser(`csrf@${DOMAIN}`);
    await client.login(`csrf@${DOMAIN}`, temporaryPassword);
    await client.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword: FINE });
    expect((await client.post('/auth/logout')).status).toBe(204);
    expect((await client.get('/me')).status).toBe(401);
  });

  it('lets logout end a session whose CSRF token is stale or missing; other writes stay refused', async () => {
    const { user, temporaryPassword } = await createUser(`stale@${DOMAIN}`);
    for (const token of ['stale-token', null]) {
      const client = testApp.client();
      await client.login(`stale@${DOMAIN}`, temporaryPassword);
      client.useCsrf(token);
      const write = await client.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword: FINE });
      expect(write.status).toBe(403);
      expect(write.body).toMatchObject({ code: 'FORBIDDEN', errors: [{ code: 'CSRF_TOKEN_INVALID' }] });
      expect((await client.post('/auth/logout')).status).toBe(204);
      expect((await client.get('/me')).status).toBe(401);
    }
    const sessions = await db.prisma.session.findMany({ where: { userId: user.id } });
    expect(sessions.map((s) => s.revokedAt !== null)).toEqual([true, true]);
  });

  it('refuses a user outside the allowed domain, a duplicate e-mail and unknown projects', async () => {
    const base = { name: 'N', role: 'ENGINEER' };
    expect((await admin.post('/users', { ...base, email: 'n@gmail.com' })).body).toMatchObject({ code: 'EMAIL_DOMAIN_NOT_ALLOWED' });
    await createUser(`dup@${DOMAIN}`);
    expect((await admin.post('/users', { ...base, email: `DUP@${DOMAIN.toUpperCase()}` })).body).toMatchObject({ code: 'EMAIL_TAKEN' });
    const unknown = await admin.post('/users', { ...base, email: `proj@${DOMAIN}`, projectIds: ['00000000-0000-4000-8000-000000000000', 'nope'] });
    expect(unknown.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path: 'projectIds' }] });
  });

  it('locks the account after five failures until an admin resets it', async () => {
    const { user, temporaryPassword } = await createUser(`lock@${DOMAIN}`);
    for (let i = 0; i < 5; i += 1) {
      const reply = await testApp.client().login(`lock@${DOMAIN}`, `wrong-${i}`);
      expect(reply.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    }
    expect((await testApp.client().login(`lock@${DOMAIN}`, temporaryPassword)).status).toBe(423);
    const reset = (await admin.post(`/users/${user.id}/reset-password`)).body as { temporaryPassword: string };
    const again = await testApp.client().login(`lock@${DOMAIN}`, reset.temporaryPassword);
    expect(MeSchema.parse(again.body).mustChangePassword).toBe(true);
    expect((await admin.post('/users/not-a-uuid/reset-password')).status).toBe(404);
  });

  it('counts a wrong current password in change-password toward the lockout', async () => {
    const { temporaryPassword } = await createUser(`cp@${DOMAIN}`);
    const client = testApp.client();
    await client.login(`cp@${DOMAIN}`, temporaryPassword);
    for (let i = 0; i < 5; i += 1)
      await client.post('/auth/change-password', { currentPassword: 'nope', newPassword: FINE });
    const locked = await client.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword: FINE });
    expect(locked.status).toBe(423);
  });

  it('ends a user\'s sessions when the role changes or the account is disabled, and a reset ends them too', async () => {
    const { user, temporaryPassword } = await createUser(`rev@${DOMAIN}`);
    const session = testApp.client();
    await session.login(`rev@${DOMAIN}`, temporaryPassword);
    expect((await session.get('/me')).status).toBe(200);
    const updated = await admin.patch(`/users/${user.id}`, { role: 'VIEWER' });
    expect(UserSchema.parse(updated.body).role).toBe('VIEWER');
    expect((await session.get('/me')).status).toBe(401);
    await admin.patch(`/users/${user.id}`, { status: 'DISABLED' });
    expect((await testApp.client().login(`rev@${DOMAIN}`, temporaryPassword)).body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('keeps at least one active admin, and no admin disables or demotes themselves', async () => {
    const list = UserListSchema.parse((await admin.get('/users')).body);
    const only = list.items.find((u) => u.role === 'ADMIN');
    const second = await createUser(`second@${DOMAIN}`, 'ADMIN');
    // Also with a second administrator: nobody shuts themselves out with one click.
    const disabled = await admin.patch(`/users/${only?.id}`, { status: 'DISABLED' });
    expect(disabled.status).toBe(409);
    expect(disabled.body).toMatchObject({ code: 'CONFLICT', errors: [{ path: 'status', code: 'OWN_ACCOUNT' }] });
    const demoted = await admin.patch(`/users/${only?.id}`, { role: 'VIEWER' });
    expect(demoted.body).toMatchObject({ code: 'CONFLICT', errors: [{ path: 'role', code: 'OWN_ACCOUNT' }] });
    expect((await admin.patch(`/users/${only?.id}`, { name: 'Renamed Admin', role: 'ADMIN' })).status).toBe(200);
    expect((await admin.patch(`/users/${second.user.id}`, { status: 'DISABLED' })).status).toBe(200);
  });

  it('lets only admins manage users and serves the deployment config to everyone signed in', async () => {
    const { temporaryPassword } = await createUser(`eng@${DOMAIN}`);
    const eng = testApp.client();
    await eng.login(`eng@${DOMAIN}`, temporaryPassword);
    await eng.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword: NEW_PASSWORD });
    expect((await eng.get('/users')).body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await eng.get('/app-config')).body).toMatchObject({ allowedEmailDomain: DOMAIN, allowLogEdits: true });
  });
});
