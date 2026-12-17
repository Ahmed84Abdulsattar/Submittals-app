import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, PageParamsSchema } from './common';
import { LogTypeSchema } from './enums';
import { queryFromParams, queryToParams } from './query-string';

/**
 * What the Excel files changed in one log, and what to put right in the Excel (docs/05 section 18). Both are read from the
 * rows and the changes recorded at each sync (ADR-0024); nothing here changes the file.
 */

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

/** The numbers of a group: `count` is always complete, so it is also what the tab and the paging show. */
const groupNumbers = {
  /** Every row of the group, whatever is searched for. */
  count: z.number().int().min(1),
  /** The rows that match `q`: what can be paged through. The same as `count` without a search. */
  found: z.number().int().min(0),
};
/** Search and paging of the group asked for. The other groups answer with their first page; without a group, all are paged. */
const pageOfGroup = {
  /** Text in the reference, the title or the subcontractor. */
  q: z.string().max(200).optional(),
  ...PageParamsSchema.shape,
};

export const UpdateGroupSchema = z.object({
  id: UpdateGroupIdSchema,
  ...groupNumbers,
  /** One page (25 rows unless `pageSize` says otherwise); empty past the last page. */
  items: z.array(UpdateItemSchema),
});

/** GET /projects/{projectId}/updates. LATEST: the newest file that changed something. */
export const UpdatesQuerySchema = z.strictObject({
  logType: LogTypeSchema.default('SD'),
  period: UpdatePeriodSchema.default('LATEST'),
  group: UpdateGroupIdSchema.optional(),
  ...pageOfGroup,
});

export const ProjectUpdatesSchema = z.object({
  logType: LogTypeSchema,
  period: UpdatePeriodSchema,
  /** The newest file that changed the log: its name and when it was read. Null when the log is empty. */
  lastFile: z.object({ name: z.string(), readAt: IsoDateTimeSchema }).nullable(),
  /** Only groups with something in them, the consultant's answers first. */
  groups: z.array(UpdateGroupSchema),
});

/** GET /portfolio/updates: one log of every active project the caller may see, in numbers, over a number of days. */
export const PortfolioUpdatesQuerySchema = z.strictObject({
  logType: LogTypeSchema.default('SD'),
  period: UpdatePeriodSchema.exclude(['LATEST']).default('WEEK'),
});

const UpdateCountsSchema = z.object({
  /** The groups added up: the number on the tab of the project's own page. */
  listed: z.number().int().min(0),
  groups: z.record(UpdateGroupIdSchema, z.number().int().min(0)),
});

export const PortfolioUpdatesSchema = z.object({
  logType: LogTypeSchema,
  period: UpdatePeriodSchema.exclude(['LATEST']),
  /** Every project of the list together. */
  total: UpdateCountsSchema,
  /** By project code; projects without this log are left out. */
  projects: z.array(UpdateCountsSchema.extend({ projectId: IdSchema, code: z.string(), name: z.string() })),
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
  ...groupNumbers,
  /** One page, by reference and revision. */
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
export const DataChecksQuerySchema = z.strictObject({
  logType: LogTypeSchema.default('SD'),
  group: DataCheckIdSchema.optional(),
  ...pageOfGroup,
});

export const DataChecksSchema = z.object({
  logType: LogTypeSchema,
  /** Rows with at least one mistake (a row can be in several groups). */
  rows: z.number().int().min(0),
  groups: z.array(DataCheckGroupSchema),
  /** Every pair, over every log of the project. */
  lookAlikes: z.array(LookAlikeSchema),
});

const SHAPE = { listKeys: [], numberKeys: ['page', 'pageSize'], sortKey: 'sort' } as const;
export const updatesQueryToParams = (q: UpdatesQuery) => queryToParams(q, SHAPE);
export const updatesQueryFromParams = (p: URLSearchParams) => queryFromParams(p, SHAPE, UpdatesQuerySchema);
export const portfolioUpdatesQueryToParams = (q: PortfolioUpdatesQuery) => queryToParams(q, SHAPE);
export const portfolioUpdatesQueryFromParams = (p: URLSearchParams) => queryFromParams(p, SHAPE, PortfolioUpdatesQuerySchema);
export const dataChecksQueryToParams = (q: DataChecksQuery) => queryToParams(q, SHAPE);
export const dataChecksQueryFromParams = (p: URLSearchParams) => queryFromParams(p, SHAPE, DataChecksQuerySchema);

export type UpdatePeriod = z.infer<typeof UpdatePeriodSchema>;
export type UpdateGroupId = z.infer<typeof UpdateGroupIdSchema>;
export type UpdateItem = z.infer<typeof UpdateItemSchema>;
export type UpdateGroup = z.infer<typeof UpdateGroupSchema>;
export type UpdatesQuery = z.infer<typeof UpdatesQuerySchema>;
export type ProjectUpdates = z.infer<typeof ProjectUpdatesSchema>;
export type PortfolioUpdatesQuery = z.infer<typeof PortfolioUpdatesQuerySchema>;
export type PortfolioUpdates = z.infer<typeof PortfolioUpdatesSchema>;
export type DataCheckId = z.infer<typeof DataCheckIdSchema>;
export type DataCheckItem = z.infer<typeof DataCheckItemSchema>;
export type DataCheckGroup = z.infer<typeof DataCheckGroupSchema>;
export type LookAlike = z.infer<typeof LookAlikeSchema>;
export type DataChecksQuery = z.infer<typeof DataChecksQuerySchema>;
export type DataChecks = z.infer<typeof DataChecksSchema>;
