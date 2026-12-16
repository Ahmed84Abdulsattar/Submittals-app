import { z } from 'zod';
import { IdSchema, IsoDateSchema, IsoDateTimeSchema } from './common';
import { LogTypeSchema } from './enums';
import { RateSchema } from './kpi';

/**
 * GET /projects/{projectId}/packages (ADR-0023). A package is a value of "Location 1 – Phase / Package / Cluster" in the
 * project's log: data from the Excel, never a fixed list. One project and ONE log type at a time (D40), latest (L) rows.
 * The submittals of a package: GET /projects/{id}/submittals?logType=&location1=<name>.
 */

const count = z.number().int().min(0);

/** Detailed figures: counts as in Excel plus the approval rate (docs/05 section 11). */
export const PackageCountsSchema = z.object({
  total: count,
  approved: count,
  underReview: count,
  reviseOrRejected: count,
  overdue: count,
  lateVsPlan: count,
  approvalRate: RateSchema,
});

export const PackageKpisSchema = PackageCountsSchema.extend({
  /** Trimmed, lower-case Location 1; `(not set)` for the rows without one. */
  key: z.string(),
  /** As written in the project's Lists, else in the log; `(not set)` for the rows without a Location 1. */
  name: z.string(),
});

export const PackageBreakdownSchema = z.object({
  projectId: IdSchema,
  logType: LogTypeSchema,
  /** The app's today: what late vs plan is measured against. */
  reportDate: IsoDateSchema,
  /** False for the Material log: its template has no location columns, so `packages` is empty whatever the log holds. */
  hasPackages: z.boolean(),
  /** Lists order, then other values by name, `(not set)` last. They add up to `totals`. */
  packages: z.array(PackageKpisSchema),
  /** Every latest row of the log: equal to the tiles of GET /projects/{id}/kpis for the same log. */
  totals: PackageCountsSchema,
  /** When the Excel behind the Overdue figures was last saved. */
  fileLastSavedAt: IsoDateTimeSchema.nullable(),
});

export type PackageCounts = z.infer<typeof PackageCountsSchema>;
export type PackageKpis = z.infer<typeof PackageKpisSchema>;
export type PackageBreakdown = z.infer<typeof PackageBreakdownSchema>;
