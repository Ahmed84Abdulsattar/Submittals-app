import { isAdminRole, type AccountStatus, type UserRole } from './account';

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

/** The change by which administrators would shut themselves out (disable or demote their own account), else null. */
export function patchShutsOutSelf(
  current: { readonly id: string; readonly role: UserRole; readonly status: AccountStatus },
  patch: AccountPatch,
  actorId: string,
): 'status' | 'role' | null {
  if (current.id !== actorId || !patchRemovesAdmin(current, patch)) return null;
  return patch.status === 'DISABLED' ? 'status' : 'role';
}

/** True when applying the patch removes an active admin (disable or demote). */
export function patchRemovesAdmin(
  current: { readonly role: UserRole; readonly status: AccountStatus },
  patch: AccountPatch,
): boolean {
  const wasAdmin = isAdminRole(current.role) && current.status === 'ACTIVE';
  const role = patch.role ?? current.role;
  const status = patch.status ?? current.status;
  return wasAdmin && !(isAdminRole(role) && status === 'ACTIVE');
}
