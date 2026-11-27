import type { Account, AccountPatch, LockState, UserRole } from '../domain';

/** A user as the admin list shows it (contract `User`). */
export interface UserView {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
  readonly status: 'ACTIVE' | 'DISABLED';
  readonly mustChangePassword: boolean;
  readonly projectIds: string[];
}

export interface NewAccount {
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
  readonly passwordHash: string;
  readonly createdBy: string;
}

/** Accounts. Adapters run inside the ambient transaction of {@link UnitOfWork}. */
export interface UserRepository {
  findByEmail(email: string): Promise<Account | null>;
  findById(id: string): Promise<Account | null>;
  /** Every user with its projects, sorted by e-mail. */
  list(): Promise<UserView[]>;
  viewOf(id: string): Promise<UserView | null>;
  /** Throws `EmailTakenError` when the e-mail is already used (unique index). */
  create(account: NewAccount): Promise<string>;
  update(id: string, patch: AccountPatch): Promise<void>;
  /** Stores the hash, clears the failed-login counter and the lock, and sets `mustChangePassword`. */
  setPassword(id: string, passwordHash: string, mustChangePassword: boolean, at: Date): Promise<void>;
  saveLock(id: string, lock: LockState): Promise<void>;
  recordLogin(id: string, at: Date): Promise<void>;
  /** Locks the rows of every active admin for the rest of the transaction and returns their ids (last-admin guard). */
  lockActiveAdmins(): Promise<readonly string[]>;
}

export interface NewSession {
  readonly userId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly ip: string | null;
  readonly userAgent: string | null;
}

export interface SessionRepository {
  create(session: NewSession): Promise<void>;
  revoke(sessionId: string, at: Date): Promise<void>;
  /** Ends every session of the user, except `exceptSessionId` when given. */
  revokeAllOfUser(userId: string, at: Date, exceptSessionId?: string): Promise<void>;
}

export interface LoginAttempt {
  readonly email: string;
  readonly userId: string | null;
  readonly succeeded: boolean;
  readonly reason: string | null;
  readonly ip: string | null;
  readonly at: Date;
}

export interface AttemptLog {
  record(attempt: LoginAttempt): Promise<void>;
  /** Failed attempts on record for this address since `since` (counter of addresses that have no account). */
  failuresSince(email: string, since: Date): Promise<number>;
  /** Times of the counted failures (not those refused while locked) of this address since `since`, oldest first. */
  failureTimes(email: string, since: Date): Promise<Date[]>;
}

export interface AuditEntry {
  readonly actorId: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly after?: Record<string, unknown>;
  readonly ip?: string | null;
}

/** The audit trail. Never put a password or hash in an entry. */
export interface AuditTrail {
  record(entry: AuditEntry): Promise<void>;
}

/** Slow password hash (argon2id) and its verification. `dummyHash` is a valid hash of an unknown password. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
  dummyHash(): Promise<string>;
}

/**
 * Cryptographically random temporary passwords (ADR-0013: at least 16 characters) that meet the password rule (D61),
 * including "not the e-mail name" of the account it is for.
 */
export interface PasswordGenerator {
  generate(email: string): string;
}

/** A new random session token and the SHA-256 hash the database keeps. */
export interface TokenIssuer {
  newToken(): { token: string; tokenHash: string };
}

/** Runs the work in one database transaction (nested calls join the outer one). */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}

/** Deployment settings the identity use cases need (from the validated environment). */
export interface IdentitySettings {
  readonly allowedEmailDomain: string;
  readonly sessionIdleMinutes: number;
  readonly allowLogEdits: boolean;
  readonly sharepointConfigured: boolean;
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');
export const ATTEMPT_LOG = Symbol('ATTEMPT_LOG');
export const AUDIT_TRAIL = Symbol('AUDIT_TRAIL');
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
export const PASSWORD_GENERATOR = Symbol('PASSWORD_GENERATOR');
export const TOKEN_ISSUER = Symbol('TOKEN_ISSUER');
export const UNIT_OF_WORK = Symbol('UNIT_OF_WORK');
export const IDENTITY_SETTINGS = Symbol('IDENTITY_SETTINGS');
