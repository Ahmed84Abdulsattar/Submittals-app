import { ROLE_PERMISSIONS, type Permission, type Role, type User } from '@innovo/contracts';
import { usersMessages } from '../messages';
import { ROLES } from './user-form';

const g = usersMessages.groups;

/** What sets the role apart, in one line, read from the same ROLE_PERMISSIONS the API enforces (D31). */
export function roleSummary(role: Role): string {
  const has = (p: Permission) => ROLE_PERMISSIONS[role].includes(p);
  if (has('users:manage')) return g.admin;
  if (has('submittal:correct')) return g.correct;
  if (has('sync:run')) return g.work;
  return g.read;
}

/** "Technical Manager · can correct log data · 1 user". */
export function groupLabel(role: Role, count: number): string {
  return `${usersMessages.roles[role]} · ${roleSummary(role)} · ${g.count(count)}`;
}

/** Users ordered by role (Administrator first, as in the role guide), then by name: the order the group rows need. */
export function byRole(users: readonly User[]): User[] {
  const rank = (role: Role) => ROLES.indexOf(role);
  return [...users].sort((a, b) => rank(a.role) - rank(b.role) || a.name.localeCompare(b.name));
}

/** How many users each role has (for the group header line). */
export function roleCounts(users: readonly User[]): ReadonlyMap<Role, number> {
  const counts = new Map<Role, number>();
  for (const u of users) counts.set(u.role, (counts.get(u.role) ?? 0) + 1);
  return counts;
}

/** Two initials of a name ("Elena Engineer" → "EE"). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

export const MAX_PROJECT_CHIPS = 3;

/** Project codes of a user in order: at most three as chips, then the rest. Administrators see every project. */
export function projectChips(user: User, names: ReadonlyMap<string, string>): { chips: string[]; more: string[]; all: boolean } {
  if (user.role === 'ADMIN') return { chips: [], more: [], all: true };
  const codes = user.projectIds.map((id) => names.get(id) ?? id).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return { chips: codes.slice(0, MAX_PROJECT_CHIPS), more: codes.slice(MAX_PROJECT_CHIPS), all: false };
}
