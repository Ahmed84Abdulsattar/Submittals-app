import { z } from 'zod';
import {
  CodeSchema,
  LongTextSchema,
  MAX_FILTER_VALUES,
  ShortTextSchema,
  IdSchema,
  IsoDateSchema,
  PageParamsSchema,
  SortDirectionSchema,
  pageOf,
} from './common';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';

export const IssueTypeSchema = z.enum(['CONCERN', 'IMPACT']);

/**
 * Status of an issue (D57): a fixed list, no free text. New issues start OPEN; the allowed changes are OPEN -> CLOSED,
 * CLOSED -> REOPENED and REOPENED -> CLOSED (packages/domain). Any other change is refused with 422
 * ISSUE_STATUS_TRANSITION_NOT_ALLOWED; sending the current status again is no change and always allowed.
 */
export const ISSUE_STATUSES = ['OPEN', 'CLOSED', 'REOPENED'] as const;
export const IssueStatusSchema = z.enum(ISSUE_STATUSES);
export type IssueStatus = z.infer<typeof IssueStatusSchema>;

/** The words the UI shows for each issue status. */
export const ISSUE_STATUS_LABELS: Readonly<Record<IssueStatus, string>> = {
  OPEN: 'Open',
  CLOSED: 'Closed',
  REOPENED: 'Reopened',
};

/**
 * An open point: "Area of Concern" (CONCERN) or "Impact Log" (IMPACT) row. Fields of the other sheet are null.
 * Issues are company-wide (D46): no project field in requests or responses, no project filter.
 */
export const IssueSchema = z.object({
  id: IdSchema,
  type: IssueTypeSchema,
  title: ShortTextSchema,
  buildingCodes: z.array(CodeSchema).max(50),
  status: IssueStatusSchema,
  /** Date the issue was raised (Impact Log). */
  issuedAt: IsoDateSchema.nullable(),
  actionBy: ShortTextSchema.nullable(),
  targetDate: IsoDateSchema.nullable(),
  suggestion: LongTextSchema.nullable(),
  letterReference: ShortTextSchema.nullable(),
  eiNo: ShortTextSchema.nullable(),
  risk: ShortTextSchema.nullable(),
  affectedActivities: LongTextSchema.nullable(),
  originator: ShortTextSchema.nullable(),
});

/** GET /issues (company-wide, D46). */
export const IssuePageSchema = pageOf(IssueSchema);

/**
 * PATCH /issues/{issueId}: only the fields sent change. `type` and `id` never change. A `status` other than the current
 * one must be an allowed change (see ISSUE_STATUSES), else 422 ISSUE_STATUS_TRANSITION_NOT_ALLOWED.
 */
export const IssueUpdateSchema = IssueSchema.omit({ id: true, type: true })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Send at least one field to change');

/** Sorting by `status` follows the order of ISSUE_STATUSES (OPEN, CLOSED, REOPENED: the database enum order), not the alphabet. */
export const ISSUE_SORT_FIELDS = ['title', 'status', 'targetDate', 'risk'] as const;

export const IssueListQuerySchema = z.strictObject({
  type: z.array(IssueTypeSchema).optional(),
  status: z.array(IssueStatusSchema).max(ISSUE_STATUSES.length).optional(),
  building: z.array(CodeSchema).max(MAX_FILTER_VALUES).optional(),
  q: z.string().max(200).optional(),
  sort: z.object({ field: z.enum(ISSUE_SORT_FIELDS), direction: SortDirectionSchema }).optional(),
  ...PageParamsSchema.shape,
});

export const ISSUE_QUERY_SHAPE: QueryShape = {
  listKeys: ['type', 'status', 'building'],
  numberKeys: ['page', 'pageSize'],
  sortKey: 'sort',
};

export function issueQueryToParams(query: IssueListQuery): URLSearchParams {
  return queryToParams(query, ISSUE_QUERY_SHAPE);
}

export function issueQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, ISSUE_QUERY_SHAPE, IssueListQuerySchema);
}

export type IssueType = z.infer<typeof IssueTypeSchema>;
export type Issue = z.infer<typeof IssueSchema>;
export type IssuePage = z.infer<typeof IssuePageSchema>;
export type IssueUpdate = z.infer<typeof IssueUpdateSchema>;
export type IssueListQuery = z.infer<typeof IssueListQuerySchema>;

/**
 * POST /issues: issues are managed in the app, there is no Excel import (Q10), and belong to no project (D46).
 * `status` may be left out: a new issue starts OPEN (D57); any other start status is 422 ISSUE_STATUS_TRANSITION_NOT_ALLOWED.
 */
export const IssueCreateSchema = IssueSchema.omit({ id: true })
  .partial()
  .required({ type: true, title: true })
  .strict();

export type IssueCreate = z.infer<typeof IssueCreateSchema>;
