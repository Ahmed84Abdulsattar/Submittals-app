import { z } from 'zod';
import {
  CodeSchema,
  IdListSchema,
  IsoDateSchema,
  MAX_FILTER_VALUES,
  PageParamsSchema,
  SortDirectionSchema,
} from './common';
import { LogTypeSchema, RevisionStateSchema } from './enums';
import { checkExportPeriod, exportPeriodFields } from './export-period';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';

/** The look-ahead windows of the register (docs/05 section 16). */
export const LookAheadSchema = z.enum(['SUBMIT_14', 'SUBMIT_28', 'RETURN_14', 'RETURN_28']);
export type LookAhead = z.infer<typeof LookAheadSchema>;

const OverdueDaysSchema = z.coerce.number().int().min(1).max(9999);

export const SUBMITTAL_SORT_FIELDS = [
  'submittalRef',
  'rev',
  'logType',
  'discipline',
  'category',
  'group',
  'subcontractor',
  'status',
  'plannedSubmissionDate',
  'dateSubmitted',
  'dateReturned',
  'dueDate',
  'daysUnderReview',
  'overdueDays',
  'submissionDelayDays',
] as const;

/**
 * Filters shared by the register, the KPIs and the export. Several values in one filter are OR, filters are AND.
 * - `from`/`to` (inclusive) match Date Submitted, or Planned Submission Date for rows not submitted (NS); rows with
 *   neither date never match while a range is set (docs/05 section 10.5).
 * - `logType` is ONE log type, `SD` when absent (D40, ADR-0015 B): the logs are never combined; `SD,MS` is a 400.
 * - `location1-3` exist for the Shop Drawing template (SD and AB): sent with `logType=MS` they are a 400.
 * - `subcontractor` values may be names or keys; both are normalised with `subcontractorKey` (ADR-0015 C), so spelling
 *   variants ("Al-Futtaim L.L.C." / "AL FUTTAIM LLC") match.
 * - The register shows latest (L) rows, not retired legacy rows and not rows removed from the file, unless asked.
 */
const filterFields = {
  logType: LogTypeSchema.default('SD'),
  discipline: z.array(CodeSchema).max(MAX_FILTER_VALUES).optional(),
  group: z.array(z.string().min(1)).max(MAX_FILTER_VALUES).optional(),
  category: z.array(z.string().min(1)).max(MAX_FILTER_VALUES).optional(),
  subcontractor: z.array(z.string().min(1)).max(MAX_FILTER_VALUES).optional(),
  status: z.array(CodeSchema).max(MAX_FILTER_VALUES).optional(),
  revisionState: z.array(RevisionStateSchema).max(MAX_FILTER_VALUES).optional(),
  location1: z.array(z.string().min(1)).max(MAX_FILTER_VALUES).optional(),
  location2: z.array(z.string().min(1)).max(MAX_FILTER_VALUES).optional(),
  location3: z.array(z.string().min(1)).max(MAX_FILTER_VALUES).optional(),
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  /** Only overdue rows, as the Overdue tile counts them: Overdue Days above zero and not returned yet. */
  overdue: z.stringbool().optional(),
  /** Only overdue rows at least / at most this many days overdue. */
  overdueMin: OverdueDaysSchema.optional(),
  overdueMax: OverdueDaysSchema.optional(),
  /** Only submittals rejected (C or D) in two or more revisions. */
  rejectedTwice: z.stringbool().optional(),
  /** Only rows not submitted yet although their planned date has passed (what "Late vs plan" counts). */
  lateVsPlan: z.stringbool().optional(),
  /** Only rows planned for submission (SUBMIT) or due back from the consultant (RETURN) in the next 14 / 28 days. */
  lookAhead: LookAheadSchema.optional(),
  /** Include retired legacy rows (history). Never changes KPI figures. */
  includeRetired: z.stringbool().optional(),
  /** Include rows soft-removed from the file. */
  includeRemoved: z.stringbool().optional(),
  /** Case-insensitive substring of Submittal Ref. No. or title / description. */
  q: z.string().max(200).optional(),
};

const sortField = z.object({
  field: z.enum(SUBMITTAL_SORT_FIELDS),
  direction: SortDirectionSchema,
});

interface FilterRules {
  logType: string;
  location1?: unknown;
  location2?: unknown;
  location3?: unknown;
  from?: string | undefined;
  to?: string | undefined;
  overdueMin?: number | undefined;
  overdueMax?: number | undefined;
}

/** Rules across filters; `path` names the offending parameter in the 400. */
function checkFilters(value: FilterRules, ctx: z.RefinementCtx): void {
  const material = value.logType === 'MS';
  for (const key of ['location1', 'location2', 'location3'] as const) {
    if (material && value[key] !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: 'Location filters apply to Shop Drawings and As Built only.',
      });
    }
  }
  if (value.from !== undefined && value.to !== undefined && value.from > value.to) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: '"to" must not be before "from".' });
  }
  if (value.overdueMin !== undefined && value.overdueMax !== undefined && value.overdueMin > value.overdueMax) {
    ctx.addIssue({ code: 'custom', path: ['overdueMax'], message: '"overdueMax" must not be below "overdueMin".' });
  }
}

/**
 * Filters of the subcontractor directory and profile (ADR-0015 C): the KPI filters and the projects to look at, without
 * `subcontractor` (the page is one subcontractor) and `sort`.
 */
export const SubcontractorQuerySchema = z
  .strictObject({ ...filterFields, projectIds: IdListSchema.optional() })
  .omit({ subcontractor: true })
  .superRefine(checkFilters);

/**
 * The scope of a subcontractor's three logs side by side (docs/05 §15): projects and dates, no `logType` because the answer
 * holds each log on its own. The other filters belong to one log's template, so they are refused here.
 */
export const SubcontractorLogsQuerySchema = z
  .strictObject({
    projectIds: IdListSchema.optional(),
    from: filterFields.from,
    to: filterFields.to,
  })
  .superRefine((value, ctx) => checkFilters({ logType: 'SD', ...value }, ctx));

/**
 * GET /projects/{projectId}/exports/submittals (ADR-0031): the register's filters and sort without paging, and the period
 * as whole months (`fromMonth` / `toMonth`, both or none) instead of the days `from` / `to` (sent: 400).
 */
export const SubmittalExportQuerySchema = z
  .strictObject({ ...filterFields, sort: sortField.optional(), ...exportPeriodFields })
  .omit({ from: true, to: true })
  .superRefine((value, ctx) => {
    checkFilters(value, ctx);
    checkExportPeriod(value, ctx);
  });

/** Filters only (KPIs). */
export const SubmittalFiltersSchema = z
  .strictObject({ ...filterFields, sort: sortField.optional() })
  .superRefine(checkFilters);

/** GET /projects/{projectId}/submittals */
export const SubmittalListQuerySchema = z
  .strictObject({ ...filterFields, sort: sortField.optional(), ...PageParamsSchema.shape })
  .superRefine(checkFilters);

/** GET /portfolio/submittals: adds the projects to look at (ids the caller cannot see are ignored, never an error). */
export const PortfolioSubmittalQuerySchema = z
  .strictObject({
    ...filterFields,
    projectIds: IdListSchema.optional(),
    sort: sortField.optional(),
    ...PageParamsSchema.shape,
  })
  .superRefine(checkFilters);

/** GET /portfolio/kpis */
export const PortfolioFiltersSchema = z
  .strictObject({
    ...filterFields,
    projectIds: IdListSchema.optional(),
    sort: sortField.optional(),
  })
  .superRefine(checkFilters);

export type SubmittalFilters = z.infer<typeof SubmittalFiltersSchema>;
export type SubmittalExportQuery = z.infer<typeof SubmittalExportQuerySchema>;
export type SubmittalListQuery = z.infer<typeof SubmittalListQuerySchema>;
export type PortfolioSubmittalQuery = z.infer<typeof PortfolioSubmittalQuerySchema>;
export type PortfolioFilters = z.infer<typeof PortfolioFiltersSchema>;
export type SubcontractorQuery = z.infer<typeof SubcontractorQuerySchema>;
export type SubcontractorLogsQuery = z.infer<typeof SubcontractorLogsQuerySchema>;

export const SUBMITTAL_QUERY_SHAPE: QueryShape = {
  listKeys: [
    'discipline',
    'group',
    'category',
    'subcontractor',
    'status',
    'revisionState',
    'location1',
    'location2',
    'location3',
    'projectIds',
  ],
  numberKeys: ['page', 'pageSize', 'overdueMin', 'overdueMax'],
  sortKey: 'sort',
};

type AnyFilters =
  | SubmittalListQuery
  | SubmittalFilters
  | SubmittalExportQuery
  | PortfolioSubmittalQuery
  | PortfolioFilters
  | SubcontractorQuery
  | SubcontractorLogsQuery;

export function submittalQueryToParams(query: AnyFilters): URLSearchParams {
  return queryToParams(query, SUBMITTAL_QUERY_SHAPE);
}

export function submittalQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, SUBMITTAL_QUERY_SHAPE, SubmittalListQuerySchema);
}

export function filtersFromParams(params: URLSearchParams) {
  return queryFromParams(params, SUBMITTAL_QUERY_SHAPE, SubmittalFiltersSchema);
}

export function exportQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, SUBMITTAL_QUERY_SHAPE, SubmittalExportQuerySchema);
}

export function portfolioQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, SUBMITTAL_QUERY_SHAPE, PortfolioSubmittalQuerySchema);
}

export function portfolioFiltersFromParams(params: URLSearchParams) {
  return queryFromParams(params, SUBMITTAL_QUERY_SHAPE, PortfolioFiltersSchema);
}

export function subcontractorQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, SUBMITTAL_QUERY_SHAPE, SubcontractorQuerySchema);
}

export function subcontractorLogsQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, SUBMITTAL_QUERY_SHAPE, SubcontractorLogsQuerySchema);
}
