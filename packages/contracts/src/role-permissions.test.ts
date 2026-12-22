import { describe, expect, it } from 'vitest';
import { PermissionSchema, ROLE_PERMISSIONS, type Permission, type Role } from './reference';

/**
 * The whole role x permission table, written out by hand. The access-control suites of the API derive "allowed" from
 * ROLE_PERMISSIONS itself, so a permission added to the wrong role would keep them green; this table does not move with
 * the code. Changing a role's rights means changing this file on purpose (ADR-0012 for submittal:correct, ADR-0022 for
 * lessons:approve).
 */
const READ: readonly Permission[] = [
  'attachments:read',
  'comments:read',
  'issues:read',
  'kpis:read',
  'mapping:read',
  'projects:read',
  'snapshot:read',
  'submittals:read',
  'sync:read',
];
const WORK: readonly Permission[] = ['attachments:write', 'comments:write', 'issues:write', 'sync:run'];

const ADMIN_ONLY: readonly Permission[] = [
  'issues:manage',
  'legacy:import',
  'legacy:switch',
  'lessons:approve',
  'projects:approve',
  'projects:create',
  'projects:delete',
  'projects:image',
  'snapshot:close',
  'snapshot:reclose',
  'subcontractors:merge',
  'sync:manage',
  'users:manage',
];

const EXPECTED: Readonly<Record<Role, readonly Permission[]>> = {
  ADMIN: [...READ, ...WORK, ...ADMIN_ONLY, 'lessons:write'],
  TECHNICAL_MANAGER: [...READ, ...WORK, 'lessons:write', 'submittal:correct'],
  ENGINEER: [...READ, ...WORK, 'lessons:write'],
  VIEWER: READ,
};

const sorted = (list: readonly Permission[]): Permission[] => [...list].sort();
const holders = (permission: Permission): Role[] =>
  (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((role) => ROLE_PERMISSIONS[role].includes(permission)).sort();

describe('role permissions', () => {
  it('equals the table written out here, role by role', () => {
    const actual = Object.fromEntries(Object.entries(ROLE_PERMISSIONS).map(([role, list]) => [role, sorted(list)]));
    const expected = Object.fromEntries(Object.entries(EXPECTED).map(([role, list]) => [role, sorted(list)]));
    expect(actual).toEqual(expected);
  });

  it('gives a viewer exactly the read permissions', () => {
    expect(sorted(ROLE_PERMISSIONS.VIEWER)).toEqual(sorted(READ));
  });

  it('gives submittal:correct to the Technical Manager only, not even to an admin (ADR-0012)', () => {
    expect(holders('submittal:correct')).toEqual(['TECHNICAL_MANAGER']);
  });

  it.each(ADMIN_ONLY)('gives %s to admins only', (permission) => {
    expect(holders(permission)).toEqual(['ADMIN']);
  });

  it('assigns every permission the schema knows to at least one role, and no duplicate', () => {
    for (const permission of PermissionSchema.options) expect(holders(permission), permission).not.toEqual([]);
    for (const list of Object.values(ROLE_PERMISSIONS)) expect(new Set(list).size).toBe(list.length);
  });
});
