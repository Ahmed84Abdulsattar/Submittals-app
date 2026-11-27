import { FixedClock } from '../../../platform/clock';
import type { Account, AccountPatch, LockState } from '../domain';
import { CredentialGuard } from './credential-guard';
import {
  type AttemptLog,
  type AuditEntry,
  type AuditTrail,
  type LoginAttempt,
  type NewAccount,
  type NewSession,
  type PasswordGenerator,
  type PasswordHasher,
  type SessionRepository,
  type TokenIssuer,
  type UnitOfWork,
  type UserRepository,
  type UserView,
} from './ports';
import { ProjectMemberships } from './project-memberships';

/** In-memory ports for the use-case unit tests (no database, no argon2). */
export class FakeUsers implements UserRepository {
  readonly accounts = new Map<string, Account>();
  private nextId = 1;
  adminsLocked = 0;

  add(partial: Partial<Account> & { email: string }): Account {
    const account: Account = {
      id: `u${this.nextId++}`,
      name: 'Test',
      role: 'ENGINEER',
      status: 'ACTIVE',
      passwordHash: 'hash:secret-password-1',
      mustChangePassword: false,
      lock: { failedCount: 0, lockedUntil: null },
      ...partial,
    };
    this.accounts.set(account.id, account);
    return account;
  }

  findByEmail = async (email: string) =>
    [...this.accounts.values()].find((a) => a.email === email) ?? null;
  findById = async (id: string) => this.accounts.get(id) ?? null;
  list = async (): Promise<UserView[]> => [...this.accounts.values()].map((a) => this.view(a));
  viewOf = async (id: string) => {
    const a = this.accounts.get(id);
    return a === undefined ? null : this.view(a);
  };
  create = async (input: NewAccount) =>
    this.add({ email: input.email, name: input.name, role: input.role, passwordHash: input.passwordHash, mustChangePassword: true }).id;
  update = async (id: string, patch: AccountPatch) => {
    const a = this.accounts.get(id);
    if (a === undefined) return;
    this.accounts.set(id, {
      ...a,
      ...(patch.name === undefined ? {} : { name: patch.name }),
      ...(patch.role === undefined ? {} : { role: patch.role }),
      ...(patch.status === undefined ? {} : { status: patch.status }),
    });
  };
  setPassword = async (id: string, passwordHash: string, mustChangePassword: boolean) => {
    const a = this.accounts.get(id);
    if (a !== undefined)
      this.accounts.set(id, { ...a, passwordHash, mustChangePassword, lock: { failedCount: 0, lockedUntil: null } });
  };
  saveLock = async (id: string, lock: LockState) => {
    const a = this.accounts.get(id);
    if (a !== undefined) this.accounts.set(id, { ...a, lock });
  };
  recordLogin = async () => undefined;
  lockActiveAdmins = async () => {
    this.adminsLocked += 1;
    return [...this.accounts.values()].filter((a) => a.role === 'ADMIN' && a.status === 'ACTIVE').map((a) => a.id);
  };

  private view(a: Account): UserView {
    return { id: a.id, email: a.email, name: a.name, role: a.role, status: a.status, mustChangePassword: a.mustChangePassword, projectIds: [] };
  }
}

export class FakeSessions implements SessionRepository {
  readonly created: NewSession[] = [];
  readonly revoked: { userId?: string; sessionId?: string; except?: string }[] = [];
  create = async (s: NewSession) => void this.created.push(s);
  revoke = async (sessionId: string) => void this.revoked.push({ sessionId });
  revokeAllOfUser = async (userId: string, _at: Date, except?: string) =>
    void this.revoked.push({ userId, ...(except === undefined ? {} : { except }) });
}

export class FakeAttempts implements AttemptLog {
  readonly log: LoginAttempt[] = [];
  record = async (a: LoginAttempt) => void this.log.push(a);
  failuresSince = async (email: string, since: Date) =>
    this.log.filter((a) => a.email === email && !a.succeeded && a.reason !== 'LOCKED' && a.at >= since).length;
  failureTimes = async (email: string, since: Date) =>
    this.log
      .filter((a) => a.email === email && !a.succeeded && a.reason !== 'LOCKED' && a.at >= since)
      .map((a) => a.at)
      .sort((x, y) => x.getTime() - y.getTime());
}

export class FakeAudit implements AuditTrail {
  readonly entries: AuditEntry[] = [];
  record = async (e: AuditEntry) => void this.entries.push(e);
}

export const fakeHasher: PasswordHasher = {
  hash: async (p) => `hash:${p}`,
  verify: async (p, h) => h === `hash:${p}`,
  dummyHash: async () => 'hash:nobody-knows-this',
};

export const fakeGenerator: PasswordGenerator = { generate: () => 'Temp-Password-1234567' };
export const fakeTokens: TokenIssuer = { newToken: () => ({ token: 'tok', tokenHash: 'tok-hash' }) };
export const inlineUnitOfWork: UnitOfWork = { run: (work) => work() };

export class FakeMemberships extends ProjectMemberships {
  knownProjects = new Set(['p1', 'p2']);
  replaced: { userId: string; projectIds: readonly string[] }[] = [];
  unknownUserIds = async () => [];
  unknownProjectIds = async (ids: readonly string[]) => ids.filter((id) => !this.knownProjects.has(id));
  allProjectIds = async () => [...this.knownProjects];
  projectIdsOfMember = async () => [];
  activeProjectIdsOfMember = async () => ['p1'];
  memberIdsOfProject = async () => [];
  isMember = async () => false;
  replaceUserProjects = async (userId: string, projectIds: readonly string[]) => void this.replaced.push({ userId, projectIds });
  replaceProjectMembers = async () => undefined;
}

export const NOW = new Date('2026-11-17T10:00:00Z');

export function world() {
  const users = new FakeUsers();
  const attempts = new FakeAttempts();
  const clock = new FixedClock(NOW);
  const credentials = new CredentialGuard(users, attempts, fakeHasher, clock);
  return { users, attempts, clock, credentials, sessions: new FakeSessions(), audit: new FakeAudit(), memberships: new FakeMemberships() };
}
