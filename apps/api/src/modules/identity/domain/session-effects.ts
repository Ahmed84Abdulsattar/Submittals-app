import type { AccountStatus, UserRole } from './account';

export interface AccountPatch {
  readonly name?: string | undefined;
  readonly role?: UserRole | undefined;
  readonly status?: AccountStatus | undefined;
}

/** A role or status change ends the user's sessions so the new rights apply at once (ADR-0013). */
export const patchEndsSessions = (
  current: { readonly role: UserRole; readonly status: AccountStatus },
  patch: AccountPatch,
): boolean =>
  (patch.role !== undefined && patch.role !== current.role) ||
  (patch.status !== undefined && patch.status !== current.status);

/** True when applying the patch removes an active admin (disable or demote). */
export function patchRemovesAdmin(
  current: { readonly role: UserRole; readonly status: AccountStatus },
  patch: AccountPatch,
): boolean {
  const wasAdmin = current.role === 'ADMIN' && current.status === 'ACTIVE';
  const role = patch.role ?? current.role;
  const status = patch.status ?? current.status;
  return wasAdmin && !(role === 'ADMIN' && status === 'ACTIVE');
}
