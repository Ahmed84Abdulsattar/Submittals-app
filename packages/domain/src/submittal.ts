import type { ConsultantCode, LogType, OverdueSource, RowSource, Status } from './codes';
import type { IsoDate } from './dates';

/** Value of a project custom field (an extra column right of Remarks): text or number; dates as ISO text. */
export type CustomFieldValue = string | number;

/** One drawing of a combined legacy Shop Drawing submittal (ADR-0011 A2). */
export interface LegacyDrawing {
  readonly drawingNo: string | null;
  readonly title: string | null;
  /** That drawing's own status (UR when it had no code). */
  readonly status: Status;
}

/**
 * One log row = one revision of one Submittal Ref. No. (docs/05 §2, ADR-0007), as imported: input columns only.
 * Calculated columns (L/S/X, Status, Discipline, Group, Due Date, Days Under Review, Submission Delay) are never stored
 * here; `evaluateRows` derives them. The one exception is `overdueDays`, read from the Excel as-is (ADR-0007 §4).
 * SD-only fields are null on MS rows and vice versa. This is the importer's output and the input of every rule.
 */
export interface SubmittalRowData {
  readonly logType: LogType;
  /** Trimmed, internal spaces collapsed, case kept for display; compared upper-case. */
  readonly submittalRef: string;
  /** Numeric; blank / "0" = 0. */
  readonly rev: number;
  readonly folderLink: string | null;
  /** SD: Category input (a Lists category name). MS: null (derived from the material item). */
  readonly category: string | null;
  /** MS: Material Item input. SD: null. */
  readonly materialItem: string | null;
  /** Legacy only: the source Discipline column, normalised; used when no category / item gives one. */
  readonly sourceDiscipline: string | null;
  /** SD "Submittal Title / Description". MS: null (see materialDescription). */
  readonly title: string | null;
  readonly subcontractor: string | null;
  readonly subconTransmittalNo: string | null;
  /** SD "Workflow Ref." / MS "Aconex / Workflow Ref.". */
  readonly workflowRef: string | null;
  readonly plannedSubmissionDate: IsoDate | null;
  readonly dateSubmitted: IsoDate | null;
  readonly dateReturned: IsoDate | null;
  /** Normalised consultant code (`normaliseConsultantCode`); null = blank or unrecognised. */
  readonly consultantCode: ConsultantCode | null;
  /** Unified: the Excel value as-is (blank = 0). Legacy (CALCULATED): ignored, recalculated for the report date. */
  readonly overdueDays: number;
  readonly overdueSource: OverdueSource;
  readonly remarks: string | null;
  // Shop Drawing fields
  readonly location1: string | null;
  readonly location2: string | null;
  readonly location3: string | null;
  readonly drawingNo: string | null;
  readonly drawingTitle: string | null;
  readonly sheetCount: number | null;
  /** "Y" / "N" / "N/A" or other text as typed. */
  readonly clearCopy: string | null;
  readonly bbs: string | null;
  // Material Submittal fields
  readonly materialDescription: string | null;
  readonly manufacturer: string | null;
  readonly dateReceivedFromSubcon: IsoDate | null;
  readonly consultantResponseRef: string | null;
  readonly sampleRequired: string | null;
  readonly sampleRef: string | null;
  readonly sustainabilityReview: string | null;
  readonly transmittalToSubcon: string | null;
  readonly dateSentToSubcon: IsoDate | null;
  // Provenance
  /** Unknown extra columns, keyed by header text (ADR-0007 §3). Never correctable, never in KPIs. */
  readonly customFields: Readonly<Record<string, CustomFieldValue>>;
  readonly source: RowSource;
  /** Source file id; part of the identity of legacy rows (ADR-0011). */
  readonly sourceFileId: string | null;
  /** Excel row number in the source file (first drawing row for combined legacy records). */
  readonly sourceRow: number | null;
  /** Legacy SD only: the drawings combined into this record; empty otherwise. */
  readonly drawings: readonly LegacyDrawing[];
  /** Legacy rows retired after the switch to the unified file: read-only history, never in KPIs. */
  readonly retired: boolean;
}

/** A stored row with identity. `rowKey` is `rowKeyOf` at import time (ADR-0007 §7). */
export interface SubmittalRow extends SubmittalRowData {
  readonly id: string;
  readonly projectId: string;
  readonly rowKey: string;
}

/** Input columns a Technical Manager may correct (ADR-0012): not Ref. / Rev., not calculated, not custom fields. */
export type CorrectableField =
  | 'folderLink'
  | 'category'
  | 'materialItem'
  | 'title'
  | 'subcontractor'
  | 'subconTransmittalNo'
  | 'workflowRef'
  | 'plannedSubmissionDate'
  | 'dateSubmitted'
  | 'dateReturned'
  | 'consultantCode'
  | 'overdueDays'
  | 'remarks'
  | 'location1'
  | 'location2'
  | 'location3'
  | 'drawingNo'
  | 'drawingTitle'
  | 'sheetCount'
  | 'clearCopy'
  | 'bbs'
  | 'materialDescription'
  | 'manufacturer'
  | 'dateReceivedFromSubcon'
  | 'consultantResponseRef'
  | 'sampleRequired'
  | 'sampleRef'
  | 'sustainabilityReview'
  | 'transmittalToSubcon'
  | 'dateSentToSubcon';

const SD_TEMPLATE_FIELDS: readonly CorrectableField[] = [
  'folderLink',
  'category',
  'location1',
  'location2',
  'location3',
  'title',
  'drawingNo',
  'drawingTitle',
  'sheetCount',
  'subcontractor',
  'subconTransmittalNo',
  'workflowRef',
  'plannedSubmissionDate',
  'dateSubmitted',
  'dateReturned',
  'consultantCode',
  'overdueDays',
  'clearCopy',
  'bbs',
  'remarks',
];

/** Correctable fields per log type (the input columns of that template; As Built = the SD template, ADR-0015). */
export const CORRECTABLE_FIELDS: Readonly<Record<LogType, readonly CorrectableField[]>> = {
  SD: SD_TEMPLATE_FIELDS,
  AB: SD_TEMPLATE_FIELDS,
  MS: [
    'folderLink',
    'materialItem',
    'materialDescription',
    'manufacturer',
    'subcontractor',
    'subconTransmittalNo',
    'dateReceivedFromSubcon',
    'workflowRef',
    'plannedSubmissionDate',
    'dateSubmitted',
    'dateReturned',
    'consultantResponseRef',
    'consultantCode',
    'overdueDays',
    'sampleRequired',
    'sampleRef',
    'sustainabilityReview',
    'transmittalToSubcon',
    'dateSentToSubcon',
    'remarks',
  ],
};

export function isCorrectableField(logType: LogType, field: string): field is CorrectableField {
  return (CORRECTABLE_FIELDS[logType] as readonly string[]).includes(field);
}

/** What a list calls the row: its title (SD, AB) or material description (MS), else the drawing title or material item. */
export const titleOfRow = (
  row: Partial<Pick<SubmittalRowData, 'title' | 'materialDescription' | 'drawingTitle' | 'materialItem'>>,
): string | null => row.title ?? row.materialDescription ?? row.drawingTitle ?? row.materialItem ?? null;
