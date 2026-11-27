export type UserRole = 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER';
export type AccountStatus = 'ACTIVE' | 'DISABLED';

/** Failed-sign-in counter of an account (ADR-0013): shared by login and change-password. */
export interface LockState {
  readonly failedCount: number;
  readonly lockedUntil: Date | null;
}

export interface Account {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
  readonly status: AccountStatus;
  readonly passwordHash: string;
  readonly mustChangePassword: boolean;
  readonly lock: LockState;
}

/** True for an account that may sign in: active, i.e. not disabled. */
export const isActive = (account: Pick<Account, 'status'>): boolean => account.status === 'ACTIVE';

/** True when the account is (or would become, after a patch) an active admin. */
export const isActiveAdmin = (account: Pick<Account, 'role' | 'status'>): boolean =>
  account.role === 'ADMIN' && account.status === 'ACTIVE';
