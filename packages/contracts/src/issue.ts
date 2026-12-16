import { z } from 'zod';
import {
  CodeSchema,
  LongTextSchema,
  MAX_FILTER_VALUES,
  ShortTextSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  PageParamsSchema,
  SortDirectionSchema,
  pageOf,
} from './common';
import { LogTypeSchema } from './enums';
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

export const MAX_ISSUE_SUBMITTALS = 20;

/** A submittal an issue affects: the Ref. in its log, whatever the revision, so the link survives every new file. */
export const IssueSubmittalRefSchema = z.strictObject({
  projectId: IdSchema,
  logType: LogTypeSchema,
  submittalRef: z.string().trim().min(1).max(200),
});
export const IssueSubmittalSchema = z.object({
  ...IssueSubmittalRefSchema.shape,
  /** The latest revision, to open it; null when the log no longer has the Ref. */
  submittalId: IdSchema.nullable(),
  title: z.string().nullable(),
});

/**
 * An open point: "Area of Concern" (CONCERN) or "Impact Log" (IMPACT) row. Fields of the other sheet are null.
 * Issues are company-wide (D46): everyone sees every issue. Since Dec 2026 (ADR-0017 amendment A1) an issue may NAME the
 * projects it concerns (`projectIds`, optional) so a project's month-end report can list the issues raised and closed in
 * that month; it still shows to everyone. `resolution` ("How it was solved") and `actionsTaken` record the outcome.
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
  /** Projects the issue concerns (none = company-wide only). */
  projectIds: z.array(IdSchema).max(50),
  /** Submittals the issue affects, of the projects the caller can open only (ADR-0017 A2). */
  submittals: z.array(IssueSubmittalSchema),
  /** Impact Log category (free text, e.g. "Design change", "Late approval"): the impact log chart groups by it. */
  category: ShortTextSchema.nullable(),
  /** How it was solved. */
  resolution: LongTextSchema.nullable(),
  /** Actions taken (and who took them). */
  actionsTaken: LongTextSchema.nullable(),
  /** Server-set: when the issue was recorded in the app, and when it was last closed (null while open). */
  createdAt: IsoDateTimeSchema,
  closedAt: IsoDateTimeSchema.nullable(),
});

/** Fields set by the server only. */
const SERVER_FIELDS = { id: true, createdAt: true, closedAt: true } as const;

/**
 * Written as a whole list. Only submittals of projects the writer can open may be added; links to other projects, which the
 * writer is not shown, stay.
 */
const IssueSubmittalsInputSchema = z.array(IssueSubmittalRefSchema).max(MAX_ISSUE_SUBMITTALS);

/** GET /issues (company-wide, D46). */
export const IssuePageSchema = pageOf(IssueSchema);

/**
 * PATCH /issues/{issueId}: only the fields sent change. `type` and `id` never change. A `status` other than the current
 * one must be an allowed change (see ISSUE_STATUSES), else 422 ISSUE_STATUS_TRANSITION_NOT_ALLOWED.
 */
export const IssueUpdateSchema = IssueSchema.omit({ ...SERVER_FIELDS, type: true })
  .extend({ submittals: IssueSubmittalsInputSchema })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Send at least one field to change');

/** Sorting by `status` follows the order of ISSUE_STATUSES (OPEN, CLOSED, REOPENED: the database enum order), not the alphabet. */
export const ISSUE_SORT_FIELDS = ['title', 'status', 'targetDate', 'risk'] as const;

export const IssueListQuerySchema = z.strictObject({
  type: z.array(IssueTypeSchema).optional(),
  status: z.array(IssueStatusSchema).max(ISSUE_STATUSES.length).optional(),
  building: z.array(CodeSchema).max(MAX_FILTER_VALUES).optional(),
  /** Issues naming any of these projects. */
  project: z.array(IdSchema).max(MAX_FILTER_VALUES).optional(),
  /** Issues that affect this submittal, whichever of its revisions is named. */
  submittalId: IdSchema.optional(),
  q: z.string().max(200).optional(),
  sort: z.object({ field: z.enum(ISSUE_SORT_FIELDS), direction: SortDirectionSchema }).optional(),
  ...PageParamsSchema.shape,
});

export const ISSUE_QUERY_SHAPE: QueryShape = {
  listKeys: ['type', 'status', 'building', 'project'],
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
export type IssueSubmittal = z.infer<typeof IssueSubmittalSchema>;
export type IssueSubmittalRef = z.infer<typeof IssueSubmittalRefSchema>;
export type IssuePage = z.infer<typeof IssuePageSchema>;
export type IssueUpdate = z.infer<typeof IssueUpdateSchema>;
export type IssueListQuery = z.infer<typeof IssueListQuerySchema>;

/**
 * POST /issues: issues are managed in the app, there is no Excel import (Q10); company-wide, optionally naming projects.
 * `status` may be left out: a new issue starts OPEN (D57); any other start status is 422 ISSUE_STATUS_TRANSITION_NOT_ALLOWED.
 */
export const IssueCreateSchema = IssueSchema.omit(SERVER_FIELDS)
  .extend({ submittals: IssueSubmittalsInputSchema })
  .partial()
  .required({ type: true, title: true })
  .strict();

export type IssueCreate = z.infer<typeof IssueCreateSchema>;
