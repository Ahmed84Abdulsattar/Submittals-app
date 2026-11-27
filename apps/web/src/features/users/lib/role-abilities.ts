import { ROLE_PERMISSIONS, type Permission, type Role } from '@innovo/contracts';
import { usersMessages } from '../messages';

const a = usersMessages.roleGuide.abilities;

/** Ability lines of a role, read from the same ROLE_PERMISSIONS the API enforces, so the text cannot drift. */
export function abilitiesOf(role: Role): string[] {
  const has = (p: Permission) => ROLE_PERMISSIONS[role].includes(p);
  const lines: string[] = [a.read];
  if (has('sync:run')) lines.push(a.work);
  if (has('submittal:correct')) lines.push(a.correct);
  if (has('users:manage')) lines.push(a.admin);
  return lines;
}
