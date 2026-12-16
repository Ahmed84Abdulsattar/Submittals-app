import { z } from 'zod';
import { CodeSchema, IdSchema } from './common';
import { StatusCodeDefinitionSchema } from './project';

/** Project-specific lists read from the file's `Lists` sheet (data, never constants: CONTRIBUTING.md 4.7). */
export const ReferenceListsSchema = z.object({
  /**
   * The canonical disciplines of the template's reference set, in display order (D48, ADR-0017): unified v1 has 9
   * (GEN STU CIVIL ARC INT VET LAN BMU OT). `variants` are the other codes files use for one (STR, ST -> STU); a blank or
   * unknown code counts as the one `fallback` discipline (OT). Filters and breakdowns only ever carry canonical codes.
   */
  disciplines: z.array(
    z.object({
      code: CodeSchema,
      name: z.string(),
      variants: z.array(CodeSchema),
      fallback: z.boolean(),
    }),
  ),
  /** SD categories with their group and default discipline. */
  categories: z.array(
    z.object({
      name: z.string(),
      group: z.string(),
      groupCode: z.string(),
      defaultDiscipline: z.string(),
    }),
  ),
  /** MS material items and the category each belongs to. */
  materialItems: z.array(z.object({ name: z.string(), category: z.string() })),
  statusCodes: z.array(StatusCodeDefinitionSchema),
  /** SD location lists (3 lines); empty = no check. */
  locations: z.object({
    location1: z.array(z.string()),
    location2: z.array(z.string()),
    location3: z.array(z.string()),
  }),
});

/** Distinct values present in one log of the project (`?logType=`, SD when absent); locations are empty for MS. */
export const FilterOptionsSchema = z.object({
  subcontractors: z.array(z.string()),
  location1: z.array(z.string()),
  location2: z.array(z.string()),
  location3: z.array(z.string()),
  categories: z.array(z.string()),
  groups: z.array(z.string()),
  disciplines: z.array(z.string()),
});

/** Permissions the UI branches on. The server checks one per route; roles are an assignment of these. */
export const PERMISSIONS = [
  'projects:read',
  'projects:approve',
  'projects:create',
  'projects:delete',
  /** Upload, replace, re-focus and remove the project photo (D43). Seeing it needs `projects:read`. */
  'projects:image',
  'users:manage',
  'kpis:read',
  'submittals:read',
  'submittal:correct',
  'sync:read',
  'sync:run',
  'legacy:import',
  'legacy:switch',
  'sync:manage',
  'mapping:read',
  'snapshot:read',
  'snapshot:close',
  'snapshot:reclose',
  'comments:read',
  'comments:write',
  'attachments:read',
  'attachments:write',
  'issues:read',
  'issues:write',
  /** Ideas board (ADR-0021): post, comment and vote (everyone except viewers); review = set the status (admins). */
  'ideas:write',
  'ideas:review',
  'lessons:write',
  'lessons:approve',
  /** Merge two names of one subcontractor and undo it (ADR-0015 A2): changes the figures of every project (admins). */
  'subcontractors:merge',
] as const;
export const PermissionSchema = z.enum(PERMISSIONS);

export const RoleSchema = z.enum(['ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER']);

/** GET /me: the caller, with the permissions the UI uses to show or hide controls. */
export const MeSchema = z.object({
  id: IdSchema,
  name: z.string(),
  email: z.string(),
  role: RoleSchema,
  permissions: z.array(PermissionSchema),
  /** Projects the caller may see; admins see every project. */
  projectIds: z.array(IdSchema),
  /** True until the user has replaced the temporary password (ADR-0013); the UI sends them to change it. */
  mustChangePassword: z.boolean(),
});

/** GET /dev/demo-accounts (mock only): the seeded logins, so the login page can offer them. Never exists in live mode. */
export const DemoAccountSchema = z.object({
  name: z.string(),
  email: z.string(),
  role: RoleSchema,
  password: z.string(),
});
export const DemoAccountListSchema = z.array(DemoAccountSchema);

/** GET /app-config. `correctableFields` is the single list the UI and the server share (ADR-0012). */
export const AppConfigSchema = z.object({
  allowLogEdits: z.boolean(),
  sharepointConfigured: z.boolean(),
  /** E-mail domain new accounts must use (ALLOWED_EMAIL_DOMAIN, ADR-0013). */
  allowedEmailDomain: z.string(),
  correctableFields: z.object({
    SD: z.array(z.string()),
    MS: z.array(z.string()),
    AB: z.array(z.string()),
  }),
});

export type ReferenceLists = z.infer<typeof ReferenceListsSchema>;
export type FilterOptions = z.infer<typeof FilterOptionsSchema>;
export type Permission = z.infer<typeof PermissionSchema>;
export type Role = z.infer<typeof RoleSchema>;
export type Me = z.infer<typeof MeSchema>;
export type DemoAccount = z.infer<typeof DemoAccountSchema>;
export type AppConfig = z.infer<typeof AppConfigSchema>;

/** POST /dev/config (mock only): flips the corrections kill switch at runtime. */
export const DemoConfigSchema = z.strictObject({ allowLogEdits: z.boolean() });
export type DemoConfig = z.infer<typeof DemoConfigSchema>;

const READ_PERMISSIONS: readonly Permission[] = [
  'projects:read',
  'kpis:read',
  'submittals:read',
  'sync:read',
  'mapping:read',
  'snapshot:read',
  'comments:read',
  'attachments:read',
  'issues:read',
];
const WORK_PERMISSIONS: readonly Permission[] = [
  'comments:write',
  'attachments:write',
  'issues:write',
  'ideas:write',
  'sync:run',
];

/**
 * Role to permission assignment, enforced at the edge by the API and shown by the UI (`Me.permissions`).
 * Technical Manager has `submittal:correct`; admin does not (ADR-0012). Close, legacy, users, the project photo and
 * deleting a project are admin only.
 */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  ADMIN: [
    ...READ_PERMISSIONS,
    ...WORK_PERMISSIONS,
    'projects:approve',
    'projects:create',
    'projects:delete',
    'projects:image',
    'users:manage',
    'legacy:import',
    'legacy:switch',
    'sync:manage',
    'snapshot:close',
    'snapshot:reclose',
    'ideas:review',
    'lessons:write',
    // ADR-0022: admins review lessons learned before they are published.
    'lessons:approve',
    'subcontractors:merge',
  ],
  TECHNICAL_MANAGER: [...READ_PERMISSIONS, ...WORK_PERMISSIONS, 'submittal:correct', 'lessons:write'],
  ENGINEER: [...READ_PERMISSIONS, ...WORK_PERMISSIONS, 'lessons:write'],
  VIEWER: READ_PERMISSIONS,
};
