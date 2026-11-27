import { ROLE_PERMISSIONS, type Me, type Permission, type Role } from '@innovo/contracts';
import { forbidden, notFound } from './problem';
import type { StoredProject, StoredUser } from './stored';

/**
 * The role to permission assignment the real backend will enforce at the edge (docs/api section 6).
 * Every route names one permission; project data is reachable only for projects the caller is a member of.
 * The mock reads the caller from the `x-mock-user` header (contract tests) or from the login session (users.ts).
 */

/** The role to permission assignment is shared with the real API (`ROLE_PERMISSIONS` in @innovo/contracts). */
export const permissionsOf = (role: Role): readonly Permission[] => ROLE_PERMISSIONS[role];

export const userRef = (user: StoredUser) => ({ id: user.id, name: user.name });

export function can(user: StoredUser, permission: Permission): boolean {
  return permissionsOf(user.role).includes(permission);
}

/** 403 FORBIDDEN unless the caller's role has the permission. */
export function requirePermission(user: StoredUser, permission: Permission): void {
  if (!can(user, permission)) throw forbidden(`Missing permission ${permission}.`);
}

/** Admins see every project; others only active projects they are members of. */
export function canSee(user: StoredUser, project: StoredProject): boolean {
  if (user.role === 'ADMIN') return true;
  return project.status === 'ACTIVE' && project.memberIds.includes(user.id);
}

/** The project, or 404 when it does not exist or the caller may not see it (never leaks that it exists). */
export function visibleProject(
  user: StoredUser,
  projects: readonly StoredProject[],
  projectId: string,
): StoredProject {
  const found = projects.find((p) => p.id === projectId);
  if (!found || !canSee(user, found)) throw notFound(`Project "${projectId}"`);
  return found;
}

export function toMe(user: StoredUser, projects: readonly StoredProject[]): Me {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: [...permissionsOf(user.role)],
    mustChangePassword: user.mustChangePassword,
    projectIds: projects.filter((p) => canSee(user, p)).map((p) => p.id),
  };
}
