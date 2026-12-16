import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema } from './common';
import { LogTypeSchema } from './enums';
import { queryFromParams, queryToParams } from './query-string';

/**
 * What the Excel files changed in one log, and what to put right in the Excel (docs/05 section 18). Both are read from the
 * rows and the changes recorded at each sync (ADR-0024); nothing here changes the file.
 */

export const MAX_UPDATE_ITEMS = 100;

export const UpdatePeriodSchema = z.enum(['LATEST', 'WEEK', 'MONTH']);
export const UpdateGroupIdSchema = z.enum(['APPROVED', 'REJECTED', 'SUBMITTED', 'NEWLY_OVERDUE', 'NEW', 'PLAN_MOVED', 'OTHER', 'REMOVED']);

const RowRefSchema = z.object({
  id: IdSchema,
  submittalRef: z.string(),
  rev: z.number().int().min(0),
  title: z.string().nullable(),
  subcontractor: z.string().nullable(),
});
const value = z.union([z.string(), z.number()]).nullable();

export const UpdateItemSchema = RowRefSchema.extend({
  /** The old and new code or date; for NEWLY_OVERDUE the overdue days in `after`, for NEW the status; null when neither says anything. */
  before: value,
  after: value,
});

export const UpdateGroupSchema = z.object({
  id: UpdateGroupIdSchema,
  count: z.number().int().min(1),
  /** At most `MAX_UPDATE_ITEMS`. */
  items: z.array(UpdateItemSchema),
});

/** GET /projects/{projectId}/updates. LATEST: the newest file that changed something. */
export const UpdatesQuerySchema = z.strictObject({
  logType: LogTypeSchema.default('SD'),
  period: UpdatePeriodSchema.default('LATEST'),
});

export const ProjectUpdatesSchema = z.object({
  logType: LogTypeSchema,
  period: UpdatePeriodSchema,
  /** The newest file that changed the log: its name and when it was read. Null when the log is empty. */
  lastFile: z.object({ name: z.string(), readAt: IsoDateTimeSchema }).nullable(),
  /** Only groups with something in them, the consultant's answers first. */
  groups: z.array(UpdateGroupSchema),
});

/** A mistake in the Excel: dates and code that do not fit together, or a warning of the last sync. */
export const DataCheckIdSchema = z.enum([
  'CODE_WITHOUT_RETURN_DATE',
  'RETURN_DATE_WITHOUT_CODE',
  'CODE_WITHOUT_SUBMISSION_DATE',
  'NO_DATE_AT_ALL',
  'RETURNED_BEFORE_SUBMITTED',
  'DUPLICATE_REF_REV',
  'UNKNOWN_STATUS',
  'INVALID_REV',
  'INVALID_DATE',
  'FUTURE_DATE',
  'OVERDUE_MISSING',
  'FORMULA_ERROR',
  'INVALID_NUMBER',
  'UNKNOWN_CATEGORY',
  'UNKNOWN_MATERIAL_ITEM',
  'UNKNOWN_DISCIPLINE',
  'LOCATION_NOT_IN_LIST',
  'VALUE_NOT_IN_LIST',
  'VALUE_TRUNCATED',
]);

export const DataCheckItemSchema = RowRefSchema.extend({
  /** Where to look in the Excel. */
  fileName: z.string(),
  sheet: z.string(),
  excelRow: z.number().int().min(1).nullable(),
});

export const DataCheckGroupSchema = z.object({
  id: DataCheckIdSchema,
  count: z.number().int().min(1),
  /** At most `MAX_UPDATE_ITEMS`, in the order of the Excel. */
  items: z.array(DataCheckItemSchema),
});

/** Two names that count as two subcontractors and are probably one; an admin may merge them (ADR-0015 A2). */
export const LookAlikeSchema = z.object({
  name: z.string(),
  rows: z.number().int().min(1),
  like: z.string(),
  likeRows: z.number().int().min(1),
});

/** GET /projects/{projectId}/data-checks. */
export const DataChecksQuerySchema = z.strictObject({ logType: LogTypeSchema.default('SD') });

export const DataChecksSchema = z.object({
  logType: LogTypeSchema,
  /** Rows with at least one mistake (a row can be in several groups). */
  rows: z.number().int().min(0),
  groups: z.array(DataCheckGroupSchema),
  /** Over every log of the project, at most `MAX_UPDATE_ITEMS`. */
  lookAlikes: z.array(LookAlikeSchema),
});

const SHAPE = { listKeys: [], numberKeys: [], sortKey: 'sort' } as const;
export const updatesQueryToParams = (q: UpdatesQuery) => queryToParams(q, SHAPE);
export const updatesQueryFromParams = (p: URLSearchParams) => queryFromParams(p, SHAPE, UpdatesQuerySchema);
export const dataChecksQueryToParams = (q: DataChecksQuery) => queryToParams(q, SHAPE);
export const dataChecksQueryFromParams = (p: URLSearchParams) => queryFromParams(p, SHAPE, DataChecksQuerySchema);

export type UpdatePeriod = z.infer<typeof UpdatePeriodSchema>;
export type UpdateGroupId = z.infer<typeof UpdateGroupIdSchema>;
export type UpdateItem = z.infer<typeof UpdateItemSchema>;
export type UpdateGroup = z.infer<typeof UpdateGroupSchema>;
export type UpdatesQuery = z.infer<typeof UpdatesQuerySchema>;
export type ProjectUpdates = z.infer<typeof ProjectUpdatesSchema>;
export type DataCheckId = z.infer<typeof DataCheckIdSchema>;
export type DataCheckItem = z.infer<typeof DataCheckItemSchema>;
export type DataCheckGroup = z.infer<typeof DataCheckGroupSchema>;
export type LookAlike = z.infer<typeof LookAlikeSchema>;
export type DataChecksQuery = z.infer<typeof DataChecksQuerySchema>;
export type DataChecks = z.infer<typeof DataChecksSchema>;
