import { z } from 'zod';
import { IdSchema, IsoDateSchema, IsoDateTimeSchema } from './common';

/**
 * GET .../submittals/{id}/history (ADR-0024), over every revision of the same Ref.: who had it and for how long (from the
 * effective dates), and what later files changed in its input columns. Changes are recorded from the first sync after
 * this feature went live; earlier ones are unknown, not "none".
 */
export const HolderSchema = z.enum(['SUBCONTRACTOR', 'CONTRACTOR', 'CONSULTANT']);

export const HolderStageSchema = z.object({
  rev: z.number().int().min(0),
  holder: HolderSchema,
  from: IsoDateSchema,
  /** Null while they still have it. */
  to: IsoDateSchema.nullable(),
  /** Calendar days, up to today while open. */
  days: z.number().int().min(0),
});

const value = z.union([z.string(), z.number()]).nullable();

export const SubmittalChangeSchema = z.object({
  id: IdSchema,
  rev: z.number().int().min(0),
  /** Field name of `SubmittalSchema`; never Overdue Days. */
  field: z.string(),
  oldValue: value,
  newValue: value,
  /** When the file was read, not when somebody typed it. */
  changedAt: IsoDateTimeSchema,
  fileName: z.string(),
});

export const MAX_HISTORY_CHANGES = 200;

export const SubmittalHistorySchema = z.object({
  /** Oldest first. */
  stages: z.array(HolderStageSchema),
  /** Newest first, at most `MAX_HISTORY_CHANGES`. */
  changes: z.array(SubmittalChangeSchema),
});

export type Holder = z.infer<typeof HolderSchema>;
export type HolderStage = z.infer<typeof HolderStageSchema>;
export type SubmittalChange = z.infer<typeof SubmittalChangeSchema>;
export type SubmittalHistory = z.infer<typeof SubmittalHistorySchema>;
