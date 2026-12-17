import { MAX_FAILED_LOGINS } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { HttpApiClient } from '../http-api-client';
import { expectProblem, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

/**
 * Local accounts and sign-in (ADR-0013): an admin creates users on the allowed domain, the temporary password is
 * shown once, the user must change it, five failures lock the account. Sign-in uses a client without role headers.
 */
export function describeUsers(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { admin, tm, engineer, viewer } = clients;
  const anonymous = () =>
    target.anonymous?.() ?? new HttpApiClient(target.baseUrl, target.beforeRequest);
  const newUser = { name: 'Nadia New', role: 'ENGINEER' as const };
  let domain = '';
  let email = '';
  let userId = '';
  let temporary = '';

  describe('users and sign-in (ADR-0013)', () => {
    it('shows the SharePoint connection to admins only and refuses actions that do not apply', async () => {
      for (const client of [tm, engineer, viewer]) {
        await expectProblem(client.getSharePointStatus(), 403, 'FORBIDDEN');
        await expectProblem(client.startSharePointSignIn(), 403, 'FORBIDDEN');
        await expectProblem(client.pollSharePoint(), 403, 'FORBIDDEN');
      }
      const status = await admin.getSharePointStatus();
      expect(JSON.stringify(status)).not.toMatch(/token|secret/i);
      if (!status.enabled) {
        expect(status.auth).toBeNull();
        expect(status.health).toBeNull();
        await expectProblem(admin.pollSharePoint(), 409, 'CONFLICT');
        await expectProblem(admin.startSharePointSignIn(), 409, 'CONFLICT');
      }
    });

    it('is for admins only', async () => {
      for (const client of [tm, engineer, viewer]) {
        await expectProblem(client.listUsers(), 403, 'FORBIDDEN');
        await expectProblem(
          client.createUser({ ...newUser, email: 'x@innovogroup.com' }),
          403,
          'FORBIDDEN',
        );
        await expectProblem(client.resetUserPassword('any'), 403, 'FORBIDDEN');
        await expectProblem(client.updateUser('any', { name: 'X' }), 403, 'FORBIDDEN');
      }
    });

    it('lists accounts with status and projects, never a password', async () => {
      domain = (await admin.getAppConfig()).allowedEmailDomain;
      expect(domain.length).toBeGreaterThan(2);
      const { items } = await admin.listUsers();
      expect(items.map((u) => u.role)).toEqual(
        expect.arrayContaining(['ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER']),
      );
      for (const user of items) {
        expect(user.status).toBe('ACTIVE');
        expect(Object.keys(user).sort()).toEqual(
          ['email', 'id', 'mustChangePassword', 'name', 'projectIds', 'role', 'status'].sort(),
        );
      }
    });

    it('rejects an e-mail outside the allowed domain (400 EMAIL_DOMAIN_NOT_ALLOWED)', async () => {
      await expectProblem(
        admin.createUser({ ...newUser, email: 'nadia@gmail.com' }),
        400,
        'EMAIL_DOMAIN_NOT_ALLOWED',
      );
      await expectProblem(
        admin.createUser({ ...newUser, email: 'not-an-email' }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('creates a user with a random temporary password shown once', async () => {
      email = `Nadia.New@${domain.toUpperCase()}`;
      const created = await admin.createUser({
        ...newUser,
        email,
        projectIds: [shared.projectId],
      });
      userId = created.user.id;
      temporary = created.temporaryPassword;
      expect(temporary.length).toBeGreaterThanOrEqual(16);
      expect(created.user).toMatchObject({
        email: email.toLowerCase(),
        role: 'ENGINEER',
        status: 'ACTIVE',
        mustChangePassword: true,
        projectIds: [shared.projectId],
      });
      const again = await admin.createUser({ ...newUser, email: `second@${domain}` });
      expect(again.temporaryPassword).not.toBe(temporary);
      expect(JSON.stringify(await admin.listUsers())).not.toContain(temporary);
    });

    it('refuses a second account with the same e-mail, whatever the case (409 EMAIL_TAKEN)', async () => {
      await expectProblem(
        admin.createUser({ ...newUser, email: email.toUpperCase().replace(/@.*/, `@${domain}`) }),
        409,
        'EMAIL_TAKEN',
      );
    });

    it('refuses a wrong password without saying which part was wrong (401 INVALID_CREDENTIALS)', async () => {
      await expectProblem(
        anonymous().login({ email, password: 'definitely-not-it' }),
        401,
        'INVALID_CREDENTIALS',
      );
      await expectProblem(
        anonymous().login({ email: `nobody@${domain}`, password: temporary }),
        401,
        'INVALID_CREDENTIALS',
      );
    });

    it('signs in with the temporary password and flags that it must be changed', async () => {
      const session = anonymous();
      const me = await session.login({ email, password: temporary });
      expect(me).toMatchObject({ id: userId, role: 'ENGINEER', mustChangePassword: true });
      await expectProblem(session.listProjects(), 403, 'PASSWORD_CHANGE_REQUIRED');
      expect((await session.getMe()).id).toBe(userId);
      expect(me.permissions).not.toContain('users:manage');
      expect(me.projectIds).toEqual([shared.projectId]);
    });

    it('changes the password: the old one stops working and the flag clears', async () => {
      const session = anonymous();
      await session.login({ email, password: temporary });
      await expectProblem(
        session.changePassword({
          currentPassword: 'wrong-current',
          newPassword: 'Harbour-View-2031',
        }),
        401,
        'INVALID_CREDENTIALS',
      );
      await expectProblem(
        session.changePassword({ currentPassword: temporary, newPassword: 'short' }),
        422,
        'PASSWORD_TOO_WEAK',
      );
      await session.changePassword({
        currentPassword: temporary,
        newPassword: 'Harbour-View-2031',
      });
      await expectProblem(
        anonymous().login({ email, password: temporary }),
        401,
        'INVALID_CREDENTIALS',
      );
      const me = await anonymous().login({ email, password: 'Harbour-View-2031' });
      expect(me.mustChangePassword).toBe(false);
      const session2 = anonymous();
      await session2.login({ email, password: 'Harbour-View-2031' });
      await session2.logout();
      await expectProblem(session2.getMe(), 401, 'UNAUTHENTICATED');
      expect((await admin.listUsers()).items.find((u) => u.id === userId)?.mustChangePassword).toBe(
        false,
      );
    });

    it('locks the account after repeated failures (423 ACCOUNT_LOCKED) until an admin resets the password', async () => {
      for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
        await expectProblem(
          anonymous().login({ email, password: `wrong-${i}` }),
          401,
          'INVALID_CREDENTIALS',
        );
      }
      await expectProblem(
        anonymous().login({ email, password: 'Harbour-View-2031' }),
        423,
        'ACCOUNT_LOCKED',
      );
      const reset = await admin.resetUserPassword(userId);
      expect(reset.temporaryPassword.length).toBeGreaterThanOrEqual(16);
      expect(reset.temporaryPassword).not.toBe(temporary);
      const me = await anonymous().login({ email, password: reset.temporaryPassword });
      expect(me.mustChangePassword).toBe(true);
      await expectProblem(admin.resetUserPassword('nope'), 404, 'NOT_FOUND');
    });

    it('updates role and projects, and a disabled account cannot sign in', async () => {
      const updated = await admin.updateUser(userId, { role: 'VIEWER', projectIds: [] });
      expect(updated).toMatchObject({ role: 'VIEWER', projectIds: [] });
      const disabled = await admin.updateUser(userId, { status: 'DISABLED' });
      expect(disabled.status).toBe('DISABLED');
      const reset = await admin.resetUserPassword(userId);
      await expectProblem(
        anonymous().login({ email, password: reset.temporaryPassword }),
        401,
        'INVALID_CREDENTIALS',
      );
      await expectProblem(admin.updateUser('nope', { name: 'X' }), 404, 'NOT_FOUND');
      await expectProblem(
        admin.updateUser(userId, { role: 'SUPERUSER' as 'ADMIN' }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('never lets admins disable or demote themselves, so one active admin always stays (OWN_ACCOUNT)', async () => {
      const admins = (await admin.listUsers()).items.filter(
        (u) => u.role === 'ADMIN' && u.status === 'ACTIVE',
      );
      expect(admins).toHaveLength(1);
      const [only] = admins;
      await expectProblem(
        admin.updateUser(only?.id ?? '', { status: 'DISABLED' }),
        409,
        'CONFLICT',
        'OWN_ACCOUNT',
      );
      await expectProblem(
        admin.updateUser(only?.id ?? '', { role: 'VIEWER' }),
        409,
        'CONFLICT',
        'OWN_ACCOUNT',
      );
    });
  });
}
