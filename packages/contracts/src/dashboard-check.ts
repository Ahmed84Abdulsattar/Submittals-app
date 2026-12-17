import { z } from 'zod';

/**
 * "Agrees with the Excel Dashboard" (ADR-0027): the totals Excel saved in the file beside the app's figures for the same
 * file, before corrections. Late vs plan is not compared: it changes with the day.
 */
export const DashboardFigureSchema = z.enum([
  'total',
  'approved',
  'underReview',
  'reviseOrRejected',
  'overdue',
  'approvalRate',
]);

export const DashboardComparisonSchema = z.object({
  figure: DashboardFigureSchema,
  /** The saved value (approvalRate: a fraction 0..1); null when Excel saved none. */
  excel: z.number().nullable(),
  /** The app's figure; null only for the rate of a log without submittals. */
  app: z.number().nullable(),
  /** Null when Excel saved no value. */
  agrees: z.boolean().nullable(),
});

export const DashboardCheckSchema = z.object({
  /** NOT_SAVED: nothing differs, but Excel did not save every figure. */
  result: z.enum(['AGREES', 'DIFFERS', 'NOT_SAVED']),
  figures: z.array(DashboardComparisonSchema),
});

export type DashboardFigure = z.infer<typeof DashboardFigureSchema>;
export type DashboardComparison = z.infer<typeof DashboardComparisonSchema>;
export type DashboardCheck = z.infer<typeof DashboardCheckSchema>;
