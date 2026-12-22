import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../../platform/persistence/testing';
import {
  AccountLockedError,
  EmailDomainNotAllowedError,
  EmailTakenError,
  InvalidCredentialsError,
  LastAdminError,
  PasswordTooWeakError,
  UnknownProjectsError,
} from '../domain';
import { ChangePasswordUseCase, LoginUser, LogoutUser, MeBuilder } from './auth-use-cases';
import {
  fakeGenerator,
  fakeHasher,
  fakeTokens,
  world,
} from './identity.fakes.fixture';
import { CreateUserUseCase, ResetUserPassword, UpdateUserUseCase } from './user-use-cases';

const settings = {
  allowedEmailDomain: 'innovogroup.com',
  sessionIdleMinutes: 30,
  allowLogEdits: true,
  sharepointConfigured: false,
};
const meta = { ip: '10.0.0.1', userAgent: 'vitest' };

function login(w: ReturnType<typeof world>) {
  return new LoginUser(w.users, w.sessions, fakeTokens, settings, w.clock, w.credentials, new MeBuilder(w.memberships));
}

describe('LoginUser', () => {
  it('opens a session with the token hash and a sliding expiry, and answers Me with permissions', async () => {
    const w = world();
    const account = w.users.add({ email: 'a@innovogroup.com', passwordHash: 'hash:right-password-1', mustChangePassword: true });
    const { me, token } = await login(w).execute({ email: ' A@InnovoGroup.com ', password: 'right-password-1' }, meta);
    expect(token).toBe('tok');
    expect(w.sessions.created).toEqual([
      { userId: account.id, tokenHash: 'tok-hash', expiresAt: new Date('2026-11-17T10:30:00Z'), ip: '10.0.0.1', userAgent: 'vitest' },
    ]);
    expect(me).toMatchObject({ id: account.id, role: 'ENGINEER', mustChangePassword: true, projectIds: ['p1'] });
    expect(me.permissions).not.toContain('users:manage');
  });

  it('answers the same for an unknown e-mail, a wrong password and a disabled account', async () => {
    const w = world();
    w.users.add({ email: 'a@innovogroup.com', passwordHash: 'hash:right-password-1' });
    w.users.add({ email: 'off@innovogroup.com', passwordHash: 'hash:right-password-1', status: 'DISABLED' });
    const attempts = [
      { email: 'nobody@innovogroup.com', password: 'right-password-1' },
      { email: 'a@innovogroup.com', password: 'wrong' },
      { email: 'off@innovogroup.com', password: 'right-password-1' },
    ];
    for (const input of attempts)
      await expect(login(w).execute(input, meta)).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(w.sessions.created).toHaveLength(0);
  });

  it('locks after five failures, even with the right password, and an unknown address locks too', async () => {
    const w = world();
    w.users.add({ email: 'a@innovogroup.com', passwordHash: 'hash:right-password-1' });
    for (let i = 0; i < 5; i += 1) {
      await expect(login(w).execute({ email: 'a@innovogroup.com', password: 'bad' }, meta)).rejects.toBeInstanceOf(InvalidCredentialsError);
      await expect(login(w).execute({ email: 'ghost@innovogroup.com', password: 'bad' }, meta)).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    await expect(login(w).execute({ email: 'a@innovogroup.com', password: 'right-password-1' }, meta)).rejects.toBeInstanceOf(AccountLockedError);
    await expect(login(w).execute({ email: 'ghost@innovogroup.com', password: 'bad' }, meta)).rejects.toBeInstanceOf(AccountLockedError);
  });

  it('clears the failure counter on a successful login', async () => {
    const w = world();
    const account = w.users.add({ email: 'a@innovogroup.com', passwordHash: 'hash:right-password-1' });
    for (let i = 0; i < 3; i += 1)
      await expect(login(w).execute({ email: 'a@innovogroup.com', password: 'bad' }, meta)).rejects.toThrow();
    await login(w).execute({ email: 'a@innovogroup.com', password: 'right-password-1' }, meta);
    expect(w.users.accounts.get(account.id)?.lock).toEqual({ failedCount: 0, lockedUntil: null });
  });
});

describe('LogoutUser', () => {
  it('ends the session and audits the sign-out (D39)', async () => {
    const w = world();
    await new LogoutUser(w.sessions, w.audit, new ImmediateUnitOfWork(), w.clock).execute('s1', 'u1', meta);
    expect(w.sessions.revoked).toEqual([{ sessionId: 's1' }]);
    expect(w.audit.entries).toEqual([{ actorId: 'u1', action: 'user.logout', entityType: 'user', entityId: 'u1', projectId: null, ip: '10.0.0.1' }]);
  });
});

describe('ChangePasswordUseCase', () => {
  const build = (w: ReturnType<typeof world>) =>
    new ChangePasswordUseCase(w.users, w.sessions, fakeHasher, w.audit, new ImmediateUnitOfWork(), w.clock, w.credentials, fakeTokens, settings);

  it('sets the new password, clears the flag, ends every session, opens a new one and audits without secrets', async () => {
    const w = world();
    const account = w.users.add({ email: 'a@innovogroup.com', passwordHash: 'hash:temp-password-123', mustChangePassword: true });
    const { token } = await build(w).execute(account.id, { currentPassword: 'temp-password-123', newPassword: 'A-brand-new-pass-1' }, meta);
    expect(w.users.accounts.get(account.id)).toMatchObject({ passwordHash: 'hash:A-brand-new-pass-1', mustChangePassword: false });
    // The current session is not spared: a token taken before the change stops working; the caller gets a new one.
    expect(w.sessions.revoked).toEqual([{ userId: account.id }]);
    expect(token).toBe('tok');
    expect(w.sessions.created).toEqual([
      { userId: account.id, tokenHash: 'tok-hash', expiresAt: new Date(w.clock.now().getTime() + 30 * 60_000), ip: '10.0.0.1', userAgent: 'vitest' },
    ]);
    expect(JSON.stringify(w.audit.entries)).not.toContain('A-brand-new-pass-1');
    expect(w.audit.entries[0]?.action).toBe('user.password_changed');
  });

  it('counts a wrong current password as a failed login and refuses an unchanged password', async () => {
    const w = world();
    const account = w.users.add({ email: 'a@innovogroup.com', passwordHash: 'hash:temp-password-123' });
    for (let i = 0; i < 5; i += 1)
      await expect(build(w).execute(account.id, { currentPassword: 'nope', newPassword: 'A-brand-new-pass-1' }, meta)).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(build(w).execute(account.id, { currentPassword: 'temp-password-123', newPassword: 'A-brand-new-pass-1' }, meta)).rejects.toBeInstanceOf(AccountLockedError);
    const other = w.users.add({ email: 'b@innovogroup.com', passwordHash: 'hash:Same-Password-123' });
    await expect(build(w).execute(other.id, { currentPassword: 'Same-Password-123', newPassword: 'Same-Password-123' }, meta)).rejects.toMatchObject({ failedRules: ['notCurrent'] });
  });

  it('refuses a weak new password with the failed rules (D61) and keeps the old one', async () => {
    const w = world();
    const account = w.users.add({ email: 'nadia.k@innovogroup.com', passwordHash: 'hash:temp-password-123' });
    const change = (newPassword: string) => build(w).execute(account.id, { currentPassword: 'temp-password-123', newPassword }, meta);
    const weak = change('abcdefgh');
    await expect(weak).rejects.toBeInstanceOf(PasswordTooWeakError);
    await expect(weak).rejects.toMatchObject({
      failedRules: ['length', 'digit', 'special', 'notCommon'],
      message: 'The password needs: at least 12 characters, a digit, a special character, not a common password',
    });
    await expect(change('Password123!')).rejects.toMatchObject({ failedRules: ['notCommon'] });
    await expect(change('Nadia-Lantern-2026#')).rejects.toMatchObject({ failedRules: ['notEmailName'] });
    expect(w.users.accounts.get(account.id)?.passwordHash).toBe('hash:temp-password-123');
    await change('Strong-Lantern-2026#');
    expect(w.users.accounts.get(account.id)?.passwordHash).toBe('hash:Strong-Lantern-2026#');
  });
});

describe('user management', () => {
  const create = (w: ReturnType<typeof world>) =>
    new CreateUserUseCase(w.users, w.memberships, fakeHasher, fakeGenerator, w.audit, new ImmediateUnitOfWork(), settings);
  const update = (w: ReturnType<typeof world>) =>
    new UpdateUserUseCase(w.users, w.sessions, w.memberships, w.audit, new ImmediateUnitOfWork(), w.clock);

  it('creates a user once with a temporary password and stores only its hash', async () => {
    const w = world();
    const { user, temporaryPassword } = await create(w).execute(
      { email: 'Nadia@INNOVOGROUP.com', name: 'Nadia', role: 'ENGINEER', projectIds: ['p1', 'p1'] },
      'admin1',
    );
    expect(temporaryPassword).toBe('Temp-Password-1234567');
    expect(user).toMatchObject({ email: 'nadia@innovogroup.com', mustChangePassword: true });
    expect(w.users.accounts.get(user.id)?.passwordHash).toBe(`hash:${temporaryPassword}`);
    expect(w.memberships.replaced).toEqual([{ userId: user.id, projectIds: ['p1'] }]);
    expect(JSON.stringify(w.audit.entries)).not.toContain(temporaryPassword);
  });

  it('refuses a foreign domain, a taken e-mail and unknown projects', async () => {
    const w = world();
    w.users.add({ email: 'taken@innovogroup.com' });
    const base = { name: 'N', role: 'ENGINEER' as const, projectIds: [] };
    await expect(create(w).execute({ ...base, email: 'n@gmail.com' }, 'a')).rejects.toBeInstanceOf(EmailDomainNotAllowedError);
    await expect(create(w).execute({ ...base, email: 'TAKEN@innovogroup.com' }, 'a')).rejects.toBeInstanceOf(EmailTakenError);
    await expect(create(w).execute({ ...base, email: 'n@innovogroup.com', projectIds: ['nope'] }, 'a')).rejects.toBeInstanceOf(UnknownProjectsError);
  });

  it('never removes the last active admin, but allows it when another admin exists', async () => {
    const w = world();
    const only = w.users.add({ email: 'root@innovogroup.com', role: 'ADMIN' });
    // Another administrator, disabled or demoted a moment ago, whose request was already under way.
    await expect(update(w).execute(only.id, { status: 'DISABLED' }, 'gone')).rejects.toBeInstanceOf(LastAdminError);
    await expect(update(w).execute(only.id, { role: 'VIEWER' }, 'gone')).rejects.toBeInstanceOf(LastAdminError);
    const second = w.users.add({ email: 'second@innovogroup.com', role: 'ADMIN' });
    const updated = await update(w).execute(only.id, { role: 'VIEWER' }, second.id);
    expect(updated.role).toBe('VIEWER');
    expect(w.users.adminsLocked).toBeGreaterThan(0);
  });

  it('never lets administrators disable or demote themselves, also when there is another one', async () => {
    const w = world();
    const me = w.users.add({ email: 'root@innovogroup.com', role: 'ADMIN' });
    w.users.add({ email: 'second@innovogroup.com', role: 'ADMIN' });
    await expect(update(w).execute(me.id, { status: 'DISABLED' }, me.id)).rejects.toMatchObject({ code: 'OWN_ACCOUNT', change: 'status' });
    await expect(update(w).execute(me.id, { role: 'ENGINEER' }, me.id)).rejects.toMatchObject({ code: 'OWN_ACCOUNT', change: 'role' });
    expect(w.users.accounts.get(me.id)).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
    expect(w.sessions.revoked).toEqual([]);
    const renamed = await update(w).execute(me.id, { name: 'New name', role: 'ADMIN', projectIds: [] }, me.id);
    expect(renamed.name).toBe('New name');
  });

  it('ends the sessions of a user whose role or status changes, not for a rename', async () => {
    const w = world();
    const user = w.users.add({ email: 'e@innovogroup.com' });
    await update(w).execute(user.id, { name: 'Renamed' }, 'a');
    expect(w.sessions.revoked).toEqual([]);
    await update(w).execute(user.id, { status: 'DISABLED' }, 'a');
    expect(w.sessions.revoked).toEqual([{ userId: user.id }]);
  });

  it('resets a password: new hash, must change, every session ends', async () => {
    const w = world();
    const user = w.users.add({ email: 'e@innovogroup.com', lock: { failedCount: 5, lockedUntil: new Date('2026-11-17T10:10:00Z') } });
    const reset = new ResetUserPassword(w.users, w.sessions, fakeHasher, fakeGenerator, w.audit, new ImmediateUnitOfWork(), w.clock);
    const { temporaryPassword } = await reset.execute(user.id, 'admin');
    expect(w.users.accounts.get(user.id)).toMatchObject({
      passwordHash: `hash:${temporaryPassword}`,
      mustChangePassword: true,
      lock: { failedCount: 0, lockedUntil: null },
    });
    expect(w.sessions.revoked).toEqual([{ userId: user.id }]);
  });
});
