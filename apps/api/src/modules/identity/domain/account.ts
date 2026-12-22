export type UserRole = 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER';
export type AccountStatus = 'ACTIVE' | 'DISABLED';

/** An admin sees every project and manages the users: the one place the identity module reads the role for that. */
export const isAdminRole = (role: UserRole): boolean => role === 'ADMIN';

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
