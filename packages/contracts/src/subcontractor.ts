import { z } from 'zod';
import { IdSchema, listOf } from './common';
import { LogTypeSchema } from './enums';
import {
  CountWithRateSchema,
  KpiTilesSchema,
  MonthlyProgressSchema,
  RateSchema,
  RejectionVsTargetSchema,
  SubcontractorKpisSchema,
} from './kpi';

/**
 * Subcontractor drill-down (D42, ADR-0015 C). A subcontractor is the same across projects when `subcontractorKey(name)`
 * (packages/domain) is equal. Everything is of ONE log type and of the ACTIVE projects the caller may see; KPIs on latest
 * (L) rows, monthly progress on every revision (as the template). Query: `SubcontractorQuerySchema` (submittal-query.ts).
 * Their records: GET /portfolio/submittals?logType=&subcontractor=<key>. Their full dashboard on one project:
 * GET /projects/{id}/kpis?logType=&subcontractor=<key>.
 */

const count = z.number().int().min(0);

/** Every spelling of the name found in the selection, most frequent first (the first is `name`). */
const aliases = z.array(z.string());

/** GET /portfolio/subcontractors: one row of the directory (detailed table: counts as in Excel + approval rate). */
export const SubcontractorDirectoryEntrySchema = SubcontractorKpisSchema.extend({
  aliases,
  /** Projects in scope with at least one latest row of this subcontractor. */
  projectCount: count,
});

export const SubcontractorDirectorySchema = listOf(SubcontractorDirectoryEntrySchema);

/** One project of a subcontractor's page: their figures on that project, side by side with the others. */
export const SubcontractorProjectSchema = z.object({
  projectId: IdSchema,
  code: z.string(),
  name: z.string(),
  /** Detail (counts). */
  kpis: SubcontractorKpisSchema,
  /** Summary (% first). */
  tiles: KpiTilesSchema,
});

export const SubcontractorProjectProgressSchema = z.object({
  projectId: IdSchema,
  monthlyProgress: MonthlyProgressSchema,
});

/**
 * How they perform in ONE log of the scope (docs/05 §15), next to the same figures for the whole log. Computed from latest
 * rows and the earlier revisions of those same submittals.
 */
export const SubcontractorPerformanceSchema = z.object({
  /** Approved (A, B) at Rev 0, out of the Rev 0 answers with a verdict (A, B, C, D). */
  firstTimeApproval: CountWithRateSchema.extend({ reviewed: count }),
  /** Against the target of the projects they work on; target null when these differ. */
  rejection: RejectionVsTargetSchema,
  /** Average number of times a submittal was sent (highest submitted Rev. + 1), over those sent at least once. */
  reviewRounds: z.object({ submitted: count, average: z.number().min(1).nullable() }),
  /** Place by approval rate among the subcontractors of the log with at least `minimum` latest submittals. */
  ranking: z.object({
    /** Null when `sample` is below `minimum`. */
    rank: z.number().int().min(1).nullable(),
    ranked: count,
    sample: count,
    minimum: count,
  }),
  /** Every row of the log in the same scope, whoever it belongs to. */
  wholeLog: z.object({
    approvalRate: RateSchema,
    firstTimeApprovalRate: RateSchema,
    rejectionRate: RateSchema,
    averageReviewRounds: z.number().min(1).nullable(),
  }),
});

/** One of a subcontractor's logs: its own figures. `tiles` is all zero and `performance` null when they are not in it. */
export const SubcontractorLogSchema = z.object({
  logType: LogTypeSchema,
  projectCount: count,
  tiles: KpiTilesSchema,
  performance: SubcontractorPerformanceSchema.nullable(),
});

/**
 * GET /portfolio/subcontractors/{subcontractorKey}/logs: Shop Drawings, Materials and As Built side by side, each with its
 * own figures. There is no total over the logs (D40). 404 when no log in scope names them, and for `(none)`.
 */
export const SubcontractorLogsSchema = z.object({
  key: z.string(),
  name: z.string(),
  aliases,
  logs: z.array(SubcontractorLogSchema),
});

/**
 * GET /portfolio/subcontractors/{subcontractorKey}. 404 NOT_FOUND when the key has no row in scope, and for `(none)`
 * (blank subcontractor: listed in the directory, no page).
 */
export const SubcontractorProfileSchema = z.object({
  key: z.string(),
  name: z.string(),
  aliases,
  logType: LogTypeSchema,
  /** Summary tiles over all their projects in scope. */
  tiles: KpiTilesSchema,
  /** Detail counts over all their projects in scope. */
  totals: SubcontractorKpisSchema,
  performance: SubcontractorPerformanceSchema,
  /** Largest first (total latest rows), then project code. */
  projects: z.array(SubcontractorProjectSchema),
  /** The 12 months ending in the report month, all their projects in scope. */
  monthlyProgress: MonthlyProgressSchema,
  /** Same window per project, in the order of `projects`. */
  progressByProject: z.array(SubcontractorProjectProgressSchema),
});

export type SubcontractorDirectoryEntry = z.infer<typeof SubcontractorDirectoryEntrySchema>;
export type SubcontractorDirectory = z.infer<typeof SubcontractorDirectorySchema>;
export type SubcontractorProject = z.infer<typeof SubcontractorProjectSchema>;
export type SubcontractorProjectProgress = z.infer<typeof SubcontractorProjectProgressSchema>;
export type SubcontractorPerformance = z.infer<typeof SubcontractorPerformanceSchema>;
export type SubcontractorLog = z.infer<typeof SubcontractorLogSchema>;
export type SubcontractorLogs = z.infer<typeof SubcontractorLogsSchema>;
export type SubcontractorProfile = z.infer<typeof SubcontractorProfileSchema>;
