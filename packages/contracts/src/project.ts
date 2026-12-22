import {
  PROJECT_CODE_FORMAT,
  PROJECT_CODE_MAX_LENGTH,
  isPlaceholderProjectCode,
} from '@innovo/domain';
import { z } from 'zod';
import { IdListSchema, IdSchema, IsoDateTimeSchema, listOf } from './common';
import { DashboardCheckSchema } from './dashboard-check';
import { LogTypeSchema, StatusGroupSchema, StatusSchema } from './enums';
import { FileStatusSchema } from './files';
import { ProjectImageSchema } from './project-image';
import { SourceFileRefSchema } from './sync';

/**
 * A new project is ACTIVE at once: there is no approval step (product owner, 18 Dec 2026). PENDING is kept for projects
 * left pending from before: admins only, left out of the portfolio, and set ACTIVE (or ARCHIVED) with PATCH.
 */
export const ProjectStatusSchema = z.enum(['PENDING', 'ACTIVE', 'ARCHIVED']);

export const ProjectSyncStatusSchema = z.enum([
  'NEVER_SYNCED',
  'OK',
  'WARNINGS',
  'NEEDS_CONFIRMATION',
  'FAILED',
]);

/** One row of the status code reference list (A, B, C, D, E, TR, UR, NS). */
export const StatusCodeDefinitionSchema = z.object({
  code: StatusSchema,
  description: z.string(),
  nextAction: z.string().nullable(),
  /** KPI bucket: A+B approved, UR under review, C+D rejected, NS not submitted, E+TR other. */
  category: StatusGroupSchema,
  /** Shown in the status distribution chart (unified v1: every code). */
  inDistribution: z.boolean(),
});

export const ProjectSettingsSchema = z.object({
  statusCodes: z.array(StatusCodeDefinitionSchema),
  /** Target for the rejection rate (fraction 0..1, default 0.10); a setting of the app, not a template cell. */
  rejectionTarget: z.number().min(0).max(1),
  /** The age (days) after which the Excel of a log is shown as old; a setting of the app, default 7. */
  excelAgeWarningDays: z.number().int().min(1).max(365),
});

/** How long ago the Excel of a log was last saved, at the moment of the answer. */
export const ExcelAgeSchema = z.object({
  /** Whole calendar days; 0 = today. */
  days: z.number().int().min(0),
  /** More days than `settings.excelAgeWarningDays`: Overdue Days is as old as the file. */
  old: z.boolean(),
});

/** The files a project is read from: the current unified file per log type plus any legacy files. */
export const ProjectSourceFilesSchema = z.object({
  SD: SourceFileRefSchema.nullable(),
  MS: SourceFileRefSchema.nullable(),
  AB: SourceFileRefSchema.nullable(),
  legacy: z.array(SourceFileRefSchema),
});

/** GET /projects/{projectId}. Header facts (code, name, client...) come from the unified file's header cells. */
export const ProjectSchema = z.object({
  id: IdSchema,
  /** Project Code, cell C4: the identity of the project, unique. */
  code: z.string().min(1),
  name: z.string(),
  client: z.string().nullable(),
  consultant: z.string().nullable(),
  mainContractor: z.string().nullable(),
  /** Review days for Rev 0 (I4) and for resubmissions (I5): per project, never constants. */
  reviewDaysRev0: z.number().int().min(1),
  reviewDaysResubmission: z.number().int().min(1),
  status: ProjectStatusSchema,
  sourceFiles: ProjectSourceFilesSchema,
  /** Per log, the age of its current Excel; null without one and for an old-format log (its overdue is calculated today). */
  excelAge: z.object({
    SD: ExcelAgeSchema.nullable(),
    MS: ExcelAgeSchema.nullable(),
    AB: ExcelAgeSchema.nullable(),
  }),
  /** Per log, the Dashboard sheet of its current Excel against the app's figures before corrections; null when not compared. */
  dashboardCheck: z.object({
    SD: DashboardCheckSchema.nullable(),
    MS: DashboardCheckSchema.nullable(),
    AB: DashboardCheckSchema.nullable(),
  }),
  /** When a log of the project was last read into the app: a SharePoint sync or a manual upload, old format included. */
  lastSyncedAt: IsoDateTimeSchema.nullable(),
  /** Users who can see the project (an admin assigns them, PUT .../members). */
  memberIds: z.array(IdSchema),
  settings: ProjectSettingsSchema,
  /** The project photo (D43); null = none (the UI shows the brand-ring tile with the code). */
  image: ProjectImageSchema.nullable(),
});

/**
 * Row of the project list: counts and the approval rate only (a detailed shape, docs/api section 11.4).
 * Figures count latest (L) rows of ONE log, `logType` (`?logType=`, SD when absent; D40: never both logs together).
 */
export const ProjectSummarySchema = z.object({
  id: IdSchema,
  code: z.string(),
  name: z.string(),
  client: z.string().nullable(),
  status: ProjectStatusSchema,
  /** When a log of the project was last read into the app: a SharePoint sync or a manual upload, old format included. */
  lastSyncedAt: IsoDateTimeSchema.nullable(),
  syncStatus: ProjectSyncStatusSchema,
  /** The log the figures below are of. */
  logType: LogTypeSchema,
  /** The logs the project has (an active file or live rows), in the order SD, MS, AB: the log switch options. */
  logTypes: z.array(LogTypeSchema),
  total: z.number().int().min(0),
  approved: z.number().int().min(0),
  underReview: z.number().int().min(0),
  reviseOrRejected: z.number().int().min(0),
  overdue: z.number().int().min(0),
  /** Approved / total latest rows; null when there are none. */
  approvalRate: z.number().min(0).max(1).nullable(),
  /** The project photo (D43): dashboard hero banner, project switcher, command palette; null = none. */
  image: ProjectImageSchema.nullable(),
});

export const ProjectListSchema = listOf(ProjectSummarySchema);

/**
 * POST /projects (admin, `projects:create`): creates an ACTIVE project by hand, before its first log file arrives. The
 * code follows the domain rule `newProjectCodeProblem` (letters, digits, dot, dash, underscore, no spaces, max 40, not the
 * template placeholder); imports stay lenient, only admin creation is strict. Unique whatever the case
 * (409 PROJECT_CODE_TAKEN). Omitted settings take the domain defaults (`NEW_PROJECT_REVIEW_DAYS` for both review days, `DEFAULT_REJECTION_TARGET`).
 */
export const CreateProjectSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .min(1)
    .max(PROJECT_CODE_MAX_LENGTH)
    .regex(PROJECT_CODE_FORMAT, 'Letters, digits, . - _ only')
    .refine(
      (code) => !isPlaceholderProjectCode(code),
      'The template placeholder (ixxx) is not a project code',
    ),
  name: z.string().trim().min(1).max(200),
  reviewDaysRev0: z.number().int().min(1).max(365).optional(),
  reviewDaysResubmission: z.number().int().min(1).max(365).optional(),
  rejectionTarget: z.number().min(0).max(1).optional(),
});

/** The In use file of one log in the admin project table. */
export const ProjectLogFileSchema = z.object({
  id: IdSchema,
  fileName: z.string(),
  status: FileStatusSchema,
  uploadedAt: IsoDateTimeSchema,
});

/** Row of the admin Projects table (D34). Archived projects are included. */
export const ProjectAdminRowSchema = z.object({
  id: IdSchema,
  code: z.string(),
  name: z.string(),
  status: ProjectStatusSchema,
  /** The file each log is read from now; null = no file yet (or the last one was undone / deleted). */
  files: z.object({
    SD: ProjectLogFileSchema.nullable(),
    MS: ProjectLogFileSchema.nullable(),
    AB: ProjectLogFileSchema.nullable(),
  }),
  /** Latest (L) submittals per log (D40: never one all-logs number); 0 for a log the project does not have. */
  submittals: z.object({
    SD: z.number().int().min(0),
    MS: z.number().int().min(0),
    AB: z.number().int().min(0),
  }),
  rowsToReview: z.number().int().min(0),
  lastImportAt: IsoDateTimeSchema.nullable(),
  memberCount: z.number().int().min(0),
  /** The project photo (D43), for the thumbnail column; null = none. */
  image: ProjectImageSchema.nullable(),
});

export const ProjectAdminListSchema = listOf(ProjectAdminRowSchema);

/**
 * PATCH /projects/{projectId} (admin, `projects:approve`). At least one field. `status` moves between ACTIVE and ARCHIVED
 * (archived = hidden from dashboards, read-only); a project left PENDING from before may be set either. The name is
 * trimmed.
 */
export const UpdateProjectSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(200).optional(),
    reviewDaysRev0: z.number().int().min(1).max(365).optional(),
    reviewDaysResubmission: z.number().int().min(1).max(365).optional(),
    rejectionTarget: z.number().min(0).max(1).optional(),
    excelAgeWarningDays: z.number().int().min(1).max(365).optional(),
    status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Send at least one field');

/** PUT /projects/{projectId}/members (admin). */
export const ProjectMembersSchema = z.strictObject({ userIds: IdListSchema });

const Count = z.number().int().min(0);

/**
 * GET /projects/{projectId}/delete/preview (admin, `projects:delete`): everything deleting the project removes for good,
 * so the confirm dialog can say it. `submittals` = every stored row of both logs (all revisions, legacy history included);
 * `members` = memberships that end (the user accounts stay); `monthSnapshots` = closed months, every version.
 * DELETE /projects/{projectId} then answers 204; 409 PROJECT_BUSY while a sync of the project runs. Nothing is written back
 * to SharePoint; a later sync or upload with the same Project Code starts a new project. Issues and lessons learned are
 * company-wide (D46) and not part of a project, so a delete never removes them.
 */
export const ProjectDeletePreviewSchema = z.object({
  files: Count,
  submittals: Count,
  comments: Count,
  corrections: Count,
  attachments: Count,
  reviewRows: Count,
  members: Count,
  monthSnapshots: Count,
});

export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;
export type ProjectSyncStatus = z.infer<typeof ProjectSyncStatusSchema>;
export type StatusCodeDefinition = z.infer<typeof StatusCodeDefinitionSchema>;
export type ExcelAge = z.infer<typeof ExcelAgeSchema>;
export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;
export type ProjectList = z.infer<typeof ProjectListSchema>;
export type CreateProject = z.infer<typeof CreateProjectSchema>;
export type ProjectLogFile = z.infer<typeof ProjectLogFileSchema>;
export type ProjectAdminRow = z.infer<typeof ProjectAdminRowSchema>;
export type ProjectAdminList = z.infer<typeof ProjectAdminListSchema>;
export type UpdateProject = z.infer<typeof UpdateProjectSchema>;
export type ProjectMembers = z.infer<typeof ProjectMembersSchema>;
export type ProjectDeletePreview = z.infer<typeof ProjectDeletePreviewSchema>;
