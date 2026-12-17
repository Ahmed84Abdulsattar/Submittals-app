import type { DashboardFigure } from '@innovo/domain';

/**
 * A mapping profile is data (ADR-0007): where the importer finds the header row, the project cells and each
 * canonical field. A new template version adds a new profile; old profiles keep working.
 */
export type LogType = 'SD' | 'MS' | 'AB';

/** Old-format logs are Shop Drawing or Material only: there is no legacy As Built importer (D41, ADR-0015). */
export type LegacyLogType = Exclude<LogType, 'AB'>;

/** Canonical field names of the unified templates (docs/data/import-mapping.md section 4). */
export type UnifiedField =
  | 'sn' | 'submittalRef' | 'rev' | 'revisionState' | 'folderLink' | 'discipline' | 'category' | 'group'
  | 'location1' | 'location2' | 'location3' | 'title' | 'drawingNo' | 'drawingTitle' | 'sheetCount'
  | 'subcontractor' | 'subconTransmittalNo' | 'workflowRef' | 'plannedSubmissionDate' | 'dateSubmitted'
  | 'submissionDelayDays' | 'dateReturned' | 'consultantCode' | 'status' | 'statusDescription'
  | 'daysUnderReview' | 'overdueDays' | 'clearCopy' | 'bbs' | 'remarks'
  | 'materialItem' | 'materialDescription' | 'manufacturer' | 'dateReceivedFromSubcon' | 'dueDate'
  | 'consultantResponseRef' | 'nextAction' | 'sampleRequired' | 'sampleRef' | 'sustainabilityReview'
  | 'transmittalToSubcon' | 'dateSentToSubcon';

/** Input = typed by the engineer. Calc = Excel formula (recomputed, except overdueDays). Ignored = not stored. */
export type FieldKind = 'input' | 'calculated' | 'ignored';

export type FieldType = 'text' | 'int' | 'date' | 'rev' | 'code' | 'yesNo';

export interface FieldSpec {
  readonly field: UnifiedField;
  /** Canonical header text in row 9. */
  readonly header: string;
  readonly kind: FieldKind;
  readonly type: FieldType;
  /** The column must exist in the header row, else the file is rejected (REQUIRED_COLUMN_MISSING). */
  readonly required: boolean;
  /** Alternative header texts (compared after normaliseHeader). */
  readonly aliases: readonly string[];
}

/** One mandatory-per-row rule: at least one of `anyOf` must be filled in the raw cell. `label` is what the report names. */
export interface MandatoryRule {
  readonly anyOf: readonly UnifiedField[];
  readonly label: string;
}

export interface ProjectCells {
  readonly name: string;
  readonly code: string;
  readonly client: string;
  readonly consultant: string;
  readonly mainContractor: string;
  readonly reviewDaysRev0: string;
  readonly reviewDaysResubmission: string;
  /** Label cells next to the review-day cells (sanity check for a shifted layout). */
  readonly reviewDaysRev0Label: string;
  readonly reviewDaysResubmissionLabel: string;
}

/** Where a template version shows its totals: the sheet, and the texts that start the label of each figure. */
export interface DashboardSheetSpec {
  readonly sheet: string;
  readonly labels: Readonly<Record<DashboardFigure, readonly string[]>>;
}

export interface MappingProfile {
  readonly id: string;
  readonly templateVersion: string;
  readonly logType: LogType;
  /** Canonical log sheet name; matched ignoring case and repeated spaces. */
  readonly sheet: string;
  /** Other accepted names of the log sheet (same tolerant match), e.g. "As-Built Log" for "AB Log". */
  readonly sheetAliases?: readonly string[];
  /** 1-based Excel rows. */
  readonly headerRow: number;
  readonly firstDataRow: number;
  readonly projectCells: ProjectCells;
  /** Where the workbook shows its own totals (only compared with the app's figures, ADR-0027). */
  readonly dashboard: DashboardSheetSpec;
  readonly fields: readonly FieldSpec[];
  readonly mandatory: readonly MandatoryRule[];
  /** Share of the profile's headers that must match for the profile to be recognised. */
  readonly minHeaderMatch: number;
  /** Below this share a PROFILE_PARTIAL_MATCH file warning is added. */
  readonly goodHeaderMatch: number;
  readonly maxCustomColumns: number;
}

export const PROJECT_CELLS_V1: ProjectCells = {
  name: 'C3',
  code: 'C4',
  client: 'C5',
  consultant: 'C6',
  mainContractor: 'I3',
  reviewDaysRev0: 'I4',
  reviewDaysResubmission: 'I5',
  reviewDaysRev0Label: 'G4',
  reviewDaysResubmissionLabel: 'G5',
};

export const DASHBOARD_V1: DashboardSheetSpec = {
  sheet: 'Dashboard',
  labels: {
    total: ['Total Submittals'],
    approved: ['Approved'],
    underReview: ['Under Review'],
    reviseOrRejected: ['Revise / Rejected'],
    overdue: ['Overdue'],
    approvalRate: ['Approval Rate'],
  },
};

type Spec = readonly [field: UnifiedField, header: string, kind: FieldKind, type: FieldType, required: boolean, aliases: string];

/** Compact table row to FieldSpec; aliases are comma separated plain text. */
export function fieldsFromTable(table: readonly Spec[]): FieldSpec[] {
  return table.map(([field, header, kind, type, required, aliases]) => ({
    field, header, kind, type, required,
    aliases: aliases === '' ? [] : aliases.split(',').map((a) => a.trim()),
  }));
}

export type { Spec as FieldTableRow };
