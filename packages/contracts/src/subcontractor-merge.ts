import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, ShortTextSchema, listOf } from './common';

/**
 * Subcontractor names merged by hand (ADR-0015 A2): for one firm written in ways the key rule cannot see ("Gulf Stl",
 * "Gulf Steel"). Company-wide. The rows keep their Excel value; only what they count as changes. Admins only
 * (`subcontractors:merge`).
 */

export const MAX_MERGE_REASON = 1000;

const NameSchema = ShortTextSchema.trim().min(1);
const ReasonSchema = z.string().trim().min(1).max(MAX_MERGE_REASON);
const NamedKeySchema = z.object({ key: z.string(), name: z.string() });

export const SubcontractorMergeSchema = z.object({
  id: IdSchema,
  /** The name that no longer counts on its own. */
  from: NamedKeySchema,
  /** What it counts as; `name` is the name shown everywhere. */
  into: NamedKeySchema,
  reason: z.string(),
  mergedBy: z.object({ id: IdSchema, name: z.string() }),
  mergedAt: IsoDateTimeSchema,
});

/** GET /subcontractor-merges: the merges in force, newest first. */
export const SubcontractorMergeListSchema = listOf(SubcontractorMergeSchema);

/**
 * POST /subcontractor-merges. 400 when the two names already count as one; 409 CONFLICT when an existing merge is in the
 * way (a merge is always one step deep: no chains, no cycles).
 */
export const CreateSubcontractorMergeSchema = z.strictObject({
  from: NameSchema,
  into: NameSchema,
  reason: ReasonSchema,
});

/** POST /subcontractor-merges/{mergeId}/undo: both names count on their own again. */
export const UndoSubcontractorMergeSchema = z.strictObject({ reason: ReasonSchema });

export type SubcontractorMerge = z.infer<typeof SubcontractorMergeSchema>;
export type SubcontractorMergeList = z.infer<typeof SubcontractorMergeListSchema>;
export type CreateSubcontractorMerge = z.infer<typeof CreateSubcontractorMergeSchema>;
export type UndoSubcontractorMerge = z.infer<typeof UndoSubcontractorMergeSchema>;
