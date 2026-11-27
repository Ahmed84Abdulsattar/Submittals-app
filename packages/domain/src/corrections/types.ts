import type { CorrectableField } from '../submittal';

/** A field value as compared and stored by corrections: text, number, ISO date text, or blank. */
export type FieldValue = string | number | null;

/**
 * ACTIVE = in effect; CONFLICT = the Excel changed the field to another value, still in effect until the Technical
 * Manager decides; RESOLVED = no longer in effect (Excel matched, or Excel accepted); WITHDRAWN = taken back by the TM.
 */
export type CorrectionStatus = 'ACTIVE' | 'CONFLICT' | 'RESOLVED' | 'WITHDRAWN';
export const CORRECTION_STATUSES: readonly CorrectionStatus[] = [
  'ACTIVE',
  'CONFLICT',
  'RESOLVED',
  'WITHDRAWN',
];

/** Why a correction was resolved: the Excel now matches (or, for Overdue Days, the row was returned) / TM accepted Excel. */
export type CorrectionResolution = 'AUTO_MATCHED' | 'ACCEPT_EXCEL';

/**
 * Technical Manager field-level override on top of an Excel value (ADR-0012). `excelValue` is the baseline the
 * correction was made against (replaced by the new Excel value when the TM keeps a correction in conflict).
 */
export interface Correction {
  readonly id: string;
  /** `rowKeyOf` of the corrected row (legacy rows include their source file). */
  readonly rowKey: string;
  readonly field: CorrectableField;
  readonly excelValue: FieldValue;
  readonly correctedValue: FieldValue;
  /** Mandatory. */
  readonly reason: string;
  readonly correctedBy: string;
  /** ISO timestamp (audit time, not a business date). */
  readonly correctedAt: string;
  readonly status: CorrectionStatus;
  /** Set while in CONFLICT: the Excel value of the latest sync. */
  readonly conflictExcelValue: FieldValue;
  readonly resolution: CorrectionResolution | null;
}

/** One status change produced by a rule, for the append-only audit trail. */
export interface CorrectionTransition {
  readonly correctionId: string;
  readonly from: CorrectionStatus;
  readonly to: CorrectionStatus;
  readonly resolution: CorrectionResolution | null;
  /** The Excel value seen when the change happened. */
  readonly excelValue: FieldValue;
}

/** A corrected field of an effective row: what the Excel says and what the app uses. */
export interface CorrectedField {
  readonly field: CorrectableField;
  readonly excelValue: FieldValue;
  readonly correctedValue: FieldValue;
  readonly correctionId: string;
  readonly inConflict: boolean;
}
