import { z } from 'zod';
import { IdSchema, IsoDateSchema, IsoDateTimeSchema, IsoMonthSchema } from './common';
import { RevisionStateSchema, StatusGroupSchema, StatusSchema } from './enums';

/**
 * KPI shapes, mirroring the results of @innovo/domain (a domain result passes straight into a response).
 * All figures are computed on latest (L) rows, except `monthlyProgress` (all revisions). Summary shapes (tiles, bars)
 * carry a rate next to every count; detailed shapes (`subcontractors`, `monthlyProgress`) carry counts plus the only
 * rates the Excel template shows (docs/api section 11.4). A rate is an unrounded fraction 0..1, `null` when its base is 0.
 * The portfolio sums the counts of the projects and recomputes the rates; it never averages them.
 * A summary is always of ONE log type (D40, ADR-0015 B): `scope.filters.logType` says which; logs are never combined.
 */

const count = z.number().int().min(0);
/** Unrounded fraction 0..1; null when the base is 0 (the UI shows a dash). */
export const RateSchema = z.number().min(0).max(1).nullable();

export const CountWithRateSchema = z.object({ count, rate: RateSchema });

/** Denominators of the summary rates (latest rows only). */
export const RateBasesSchema = z.object({
  /** All latest rows incl. NS and E: the base of approved / under review / revise (Q8). */
  total: count,
  /** Latest rows submitted and not returned: the base of the overdue rate. */
  withConsultant: count,
  /** Latest rows with status NS: the base of late vs plan. */
  notSubmitted: count,
});

/** The summary tiles. Total is a count only (it is the base of the others). */
export const KpiTilesSchema = z.object({
  total: count,
  /** A + B; rate = approval rate. */
  approved: CountWithRateSchema,
  underReview: CountWithRateSchema,
  /** C + D; rate = rejection rate. */
  reviseOrRejected: CountWithRateSchema,
  /** Excel Overdue Days above zero, over `withConsultant`. */
  overdue: CountWithRateSchema,
  /** NS with a submission delay above zero, over `notSubmitted`. */
  lateVsPlan: CountWithRateSchema,
});

export const RejectionVsTargetSchema = z.object({
  rate: RateSchema,
  /** Null in a portfolio whose projects have different targets. */
  target: z.number().min(0).max(1).nullable(),
  /** Rate strictly below the target; null when either is unknown. */
  met: z.boolean().nullable(),
});

export const StatusShareSchema = z.object({
  status: StatusSchema,
  description: z.string(),
  count,
  /** Over the population's total (all latest rows, or the group's total in status by group). */
  rate: RateSchema,
});

/** A share of the status distribution with the figure the project counts the status in (its status codes, project data). */
export const StatusDistributionShareSchema = StatusShareSchema.extend({
  /** A and B: APPROVED in unified v1. Absent in months frozen before 22 Dec 2026. */
  category: StatusGroupSchema.optional(),
});

/** One 100 %-stacked bar (discipline, group, category, subcontractor, Location 2); rates over the bar's total. */
export const BreakdownBarSchema = z.object({
  key: z.string(),
  label: z.string(),
  total: count,
  approved: CountWithRateSchema,
  underReview: CountWithRateSchema,
  reviseOrRejected: CountWithRateSchema,
  notSubmitted: CountWithRateSchema,
  /** E, TR and anything else outside the four buckets above. */
  other: CountWithRateSchema,
  overdue: CountWithRateSchema,
  /** The bar's latest rows submitted and not returned: the base of its overdue rate. */
  withConsultant: count,
});

/** One line of the template's Dashboard tables, as the Excel counts it. */
const StatusTableRowSchema = z.object({
  total: count,
  statuses: z.array(StatusShareSchema),
  /** Null only in months frozen before 16 Dec 2026. */
  overdue: count.nullable().default(null),
  /** "% Approved": (A + B) / total; null for a line without submittals. */
  approvalRate: RateSchema.default(null),
});

/** "Status by group": every group of the Lists sheet, empty ones too. */
export const StatusByGroupRowSchema = StatusTableRowSchema.extend({ group: z.string(), groupCode: z.string().nullable() });

/** "Status by category": every category of the Lists sheet, empty ones too. */
export const StatusByCategoryRowSchema = StatusTableRowSchema.extend({ category: z.string() });

/** Subcontractors table (detailed): counts as in Excel plus the approval rate. */
export const SubcontractorKpisSchema = z.object({
  /** `subcontractorKey(name)` (ADR-0015 C): equal across projects for the same subcontractor; `(none)` for blanks. */
  key: z.string(),
  /** The most frequent spelling in the selection. */
  name: z.string(),
  total: count,
  approved: count,
  underReview: count,
  reviseOrRejected: count,
  overdue: count,
  approvalRate: RateSchema,
});

/** One month of monthly progress (all revisions): counts per month, cumulative approval rate over the window. */
export const MonthlyProgressPointSchema = z.object({
  month: IsoMonthSchema,
  submitted: count,
  approved: count,
  cumulativeSubmitted: count,
  cumulativeApproved: count,
  /**
   * Cumulative approved / cumulative submitted, as the template shows it. Not capped at 1: a row submitted before the
   * window can be returned inside it (and filters can remove the submissions), so the ratio may exceed 100 %.
   */
  cumulativeApprovalRate: z.number().min(0).nullable(),
});

/** The 12 calendar months ending in the report month, oldest first. */
export const MonthlyProgressSchema = z.object({
  reportMonth: IsoMonthSchema,
  months: z.array(MonthlyProgressPointSchema),
});

/** How long the consultant took to answer: calendar days from Date Submitted to Date Returned (docs/05 section 19). */
const ReviewTimeSchema = z.object({
  /** Revisions answered with both dates. */
  answered: count,
  averageDays: z.number().min(0).nullable(),
  /** Answered within the review days of their project and revision; rate over `answered`. */
  inTime: CountWithRateSchema,
});
/** `allowedDays`: the projects' review days, null when they differ. */
const RevisionReviewTimeSchema = ReviewTimeSchema.extend({ allowedDays: count.nullable() });

/** Every answered revision of the selection, not only the latest. */
export const ReviewTimesSchema = z.object({
  all: ReviewTimeSchema,
  rev0: RevisionReviewTimeSchema,
  resubmission: RevisionReviewTimeSchema,
  byDiscipline: z.array(ReviewTimeSchema.extend({ key: z.string(), label: z.string() })),
  /** Answered without usable dates: in none of the figures. */
  undated: count,
});

export const KpiSummarySchema = z.object({
  scope: z.object({
    projectIds: z.array(IdSchema),
    /** The filters the figures were computed with, echoed. */
    filters: z.record(z.string(), z.unknown()),
  }),
  /** The app's today (injectable server clock), or the last day of a closed month. */
  reportDate: IsoDateSchema,
  tiles: KpiTilesSchema,
  /** The overdue rows by how many days they are overdue (`to` null = and more); they add up to the Overdue tile. Absent in months frozen before 17 Dec 2026. */
  overdueAges: z.array(z.object({ from: count, to: count.nullable(), count })).optional(),
  bases: RateBasesSchema,
  /** = tiles.approved.rate; the template's own percentage. */
  approvalRate: RateSchema,
  rejection: RejectionVsTargetSchema,
  /** Every status code of the template's Lists sheet: A, B, C, D, E, TR, UR, NS. TR is 0: a terminated row is never a latest one. */
  statusDistribution: z.array(StatusDistributionShareSchema),
  statusCounts: z.record(StatusSchema, count),
  /** Every non-retired row of the selection by L / S / X. */
  revisionStates: z.record(RevisionStateSchema, count),
  byDiscipline: z.array(BreakdownBarSchema),
  byGroup: z.array(BreakdownBarSchema),
  byCategory: z.array(BreakdownBarSchema),
  bySubcontractor: z.array(BreakdownBarSchema),
  /** Shop Drawings only; empty for Material. */
  byLocation2: z.array(BreakdownBarSchema),
  statusByGroup: z.array(StatusByGroupRowSchema),
  /** Empty in months frozen before 16 Dec 2026. */
  statusByCategory: z.array(StatusByCategoryRowSchema).default([]),
  clearCopyReminders: count,
  /** The Subcontractors tab. */
  subcontractors: z.array(SubcontractorKpisSchema),
  monthlyProgress: MonthlyProgressSchema,
  /** Live figures only: null in a closed month, whose frozen figures have none. */
  reviewTimes: ReviewTimesSchema.nullable().default(null),
  /** Portfolio only (empty for a project): one row per project, the same tiles as the dashboard. */
  byProject: z.array(
    z.object({ projectId: IdSchema, code: z.string(), name: z.string(), tiles: KpiTilesSchema }),
  ),
  /** Oldest "last saved" time among the files in scope: how current the Overdue figures are. */
  fileLastSavedAt: IsoDateTimeSchema.nullable(),
});

export type ReviewTimes = z.infer<typeof ReviewTimesSchema>;
export type Rate = z.infer<typeof RateSchema>;
export type CountWithRate = z.infer<typeof CountWithRateSchema>;
export type RateBases = z.infer<typeof RateBasesSchema>;
export type KpiTiles = z.infer<typeof KpiTilesSchema>;
export type RejectionVsTarget = z.infer<typeof RejectionVsTargetSchema>;
export type StatusShare = z.infer<typeof StatusShareSchema>;
export type StatusDistributionShare = z.infer<typeof StatusDistributionShareSchema>;
export type BreakdownBar = z.infer<typeof BreakdownBarSchema>;
export type StatusByGroupRow = z.infer<typeof StatusByGroupRowSchema>;
export type StatusByCategoryRow = z.infer<typeof StatusByCategoryRowSchema>;
export type SubcontractorKpis = z.infer<typeof SubcontractorKpisSchema>;
export type MonthlyProgressPoint = z.infer<typeof MonthlyProgressPointSchema>;
export type MonthlyProgress = z.infer<typeof MonthlyProgressSchema>;
export type KpiSummary = z.infer<typeof KpiSummarySchema>;
