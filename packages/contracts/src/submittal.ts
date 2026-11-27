import { z } from 'zod';
import { IdSchema, IsoDateSchema, IsoDateTimeSchema, listOf, pageOf } from './common';
import { RowCorrectionSchema } from './correction';
import {
  ConsultantCodeSchema,
  OverdueSourceSchema,
  RevisionStateSchema,
  RowSourceSchema,
  StatusSchema,
} from './enums';
import { RowWarningCodeSchema } from './sync-codes';

/**
 * A register row. Values are the effective ones (Technical Manager corrections applied, ADR-0012). Calculated fields
 * come from @innovo/domain; `overdueDays` is the Excel value as-is (docs/05 section 4.6) except for legacy rows.
 * A detailed shape: raw values and counts, no rates (docs/api/contracts-v2-impact.md section 11.4).
 */

const text = z.string().nullable();
const date = IsoDateSchema.nullable();
const whole = z.number().int().nullable();

export const SubmittalCustomFieldsSchema = z.record(
  z.string(),
  z.union([z.string(), z.number()]).nullable(),
);

/** Where the row sits in its file. */
export const SubmittalSourceRefSchema = z.object({
  fileId: IdSchema,
  fileName: z.string(),
  sheet: z.string(),
  rowNumber: z.number().int().min(1),
});

/** One drawing line of a combined legacy Shop Drawing submittal (ADR-0011 A2). Empty for unified rows, MS and AB. */
export const DrawingLineSchema = z.object({
  drawingNo: text,
  title: text,
  status: text,
});

export const SubmittalCoreShape = {
  id: IdSchema,
  projectId: IdSchema,
  submittalRef: z.string().min(1),
  rev: z.number().int().min(0),
  folderLink: text,
  discipline: text,
  subcontractor: text,
  subconTransmittalNo: text,
  workflowRef: text,
  plannedSubmissionDate: date,
  dateSubmitted: date,
  dateReturned: date,
  /** Raw consultant code, normalised (A B C D E TR). */
  consultantCode: ConsultantCodeSchema.nullable(),
  remarks: text,
  // computed by @innovo/domain
  revisionState: RevisionStateSchema,
  status: StatusSchema.nullable(),
  statusDescription: text,
  submissionDelayDays: whole,
  daysUnderReview: whole,
  reviewPeriodDays: z.number().int().min(1),
  dueDate: date,
  /** Excel value as-is; calculated for legacy rows (see `overdueSource`). */
  overdueDays: whole,
  overdueSource: OverdueSourceSchema,
  customFields: SubmittalCustomFieldsSchema,
  source: RowSourceSchema,
  sourceRef: SubmittalSourceRefSchema,
  warnings: z.array(RowWarningCodeSchema),
  /** Soft removal: the row disappeared from the file (ADR-0007 section 7). */
  removedFromSource: z.boolean(),
  /** Legacy row replaced by the unified file: read-only history, never counted. */
  retired: z.boolean(),
  retiredAt: IsoDateTimeSchema.nullable(),
  corrections: z.array(RowCorrectionSchema),
  /** True when any correction is ACTIVE or in CONFLICT: shows the "corrected in app" badge. */
  correctedInApp: z.boolean(),
  /** D33: an incomplete row an admin accepted from "Rows to review"; shown as "accepted with missing data". Absent = false. */
  acceptedWithMissingData: z.boolean().optional(),
  /**
   * D39: how many revisions of this Submittal Ref. No. exist (same log type): every row GET .../revisions returns (L, S, X and
   * retired legacy), at least 1 (a soft-removed row counts itself). Always set on live rows; absent only on rows frozen in a
   * month-end snapshot before 20 Nov 2026.
   */
  revisionCount: z.number().int().min(1).optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
};

/** Shop Drawing columns, shared by As Built (exactly the Shop Drawing template's columns, D41). */
const DrawingLogShape = {
  ...SubmittalCoreShape,
  category: text,
  location1: text,
  location2: text,
  location3: text,
  title: text,
  drawingNo: text,
  drawingTitle: text,
  sheetCount: whole,
  clearCopy: text,
  bbs: text,
  /** Latest row, status B, Clear Copy is not "Y" (docs/05 section 4.9). */
  clearCopyFlag: z.boolean(),
  drawings: z.array(DrawingLineSchema),
};

export const SdSubmittalSchema = z.object({ ...DrawingLogShape, logType: z.literal('SD') });

/** As Built row (D41, ADR-0015): the Shop Drawing shape; `drawings` is always empty (no old-format As Built log). */
export const AbSubmittalSchema = z.object({ ...DrawingLogShape, logType: z.literal('AB') });

export const MsSubmittalSchema = z.object({
  ...SubmittalCoreShape,
  logType: z.literal('MS'),
  category: text,
  group: text,
  materialItem: text,
  materialDescription: text,
  manufacturer: text,
  dateReceivedFromSubcon: date,
  consultantResponseRef: text,
  nextAction: text,
  sampleRequired: text,
  sampleRef: text,
  sustainabilityReview: text,
  transmittalToSubcon: text,
  dateSentToSubcon: date,
  drawings: z.array(DrawingLineSchema),
});

export const SubmittalSchema = z.discriminatedUnion('logType', [
  SdSubmittalSchema,
  MsSubmittalSchema,
  AbSubmittalSchema,
]);

export const SubmittalPageSchema = pageOf(SubmittalSchema);

/** GET .../submittals/{id}/revisions: every revision of the same Ref. (L, S, X and retired legacy), oldest first. */
export const RevisionHistorySchema = listOf(SubmittalSchema);

export type SdSubmittal = z.infer<typeof SdSubmittalSchema>;
export type MsSubmittal = z.infer<typeof MsSubmittalSchema>;
export type AbSubmittal = z.infer<typeof AbSubmittalSchema>;
export type Submittal = z.infer<typeof SubmittalSchema>;
export type SubmittalPage = z.infer<typeof SubmittalPageSchema>;
export type RevisionHistory = z.infer<typeof RevisionHistorySchema>;
export type DrawingLine = z.infer<typeof DrawingLineSchema>;
export type SubmittalSourceRef = z.infer<typeof SubmittalSourceRefSchema>;
