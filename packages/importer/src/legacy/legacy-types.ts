import type { StatusAliasTable } from '@innovo/domain';
import type { LegacyLogType as LogType } from '../unified/profile';

/**
 * Legacy profiles (ADR-0011, docs/data/legacy-import-mapping.md): data, one per project + log + source layout.
 * They are chosen explicitly by an admin (never auto-detected), are manual-upload only, and live under `legacy/` so they
 * can be deleted together when the transitional importer retires.
 */
export type LegacyField =
  | 'submittalRef' | 'rev' | 'state' | 'subcontractor' | 'subconTransmittalNo' | 'workflowRef' | 'category' | 'discipline'
  | 'title' | 'drawingNo' | 'drawingTitle' | 'sheetCount' | 'dateSubmitted' | 'dateReturned' | 'status' | 'remarks'
  | 'folderLink' | 'clearCopy' | 'bbs' | 'manufacturer' | 'materialDescription' | 'sampleRequired' | 'sampleRef'
  | 'dateReceivedFromSubcon' | 'consultantResponseRef' | 'sustainabilityReview' | 'transmittalToSubcon'
  | 'zone' | 'level' | 'mansionNo' | 'area' | 'typeCode' | 'package' | 'building' | 'midpDocNo';

/** How a source value is cut before it goes into a location line. */
export type LocationCut = 'beforeDot' | 'firstBlock';

/** Source fields joined with " / " into one location line; `cuts` shortens individual source fields. */
export interface LocationLines {
  readonly location1?: readonly LegacyField[];
  readonly location2?: readonly LegacyField[];
  readonly location3?: readonly LegacyField[];
  readonly cuts?: Readonly<Partial<Record<LegacyField, LocationCut>>>;
}

export interface LegacyProfile {
  readonly id: string;
  /** Project code the profile belongs to (`i120`); legacy files have no Project Code cell. */
  readonly project: string;
  readonly logType: LogType;
  readonly sheet: string;
  /** 1-based Excel rows. */
  readonly headerRow: number;
  readonly firstDataRow: number;
  /** Review days to suggest when the project is created (project settings are the source of truth). */
  readonly suggestedReviewDays: { readonly rev0: number; readonly resubmission: number };
  /** Column letters per field; "G,P" means the first non-empty of the listed columns. */
  readonly columns: Readonly<Partial<Record<LegacyField, string>>>;
  /** Expected header text per required field (compared after normaliseHeader); a mismatch is LEGACY_PROFILE_NOT_RECOGNISED. */
  readonly headers: Readonly<Partial<Record<LegacyField, string>>>;
  readonly statusAliases: StatusAliasTable;
  readonly locations: LocationLines;
  /** SD: the category column is looked up in the project's category map. MS and i134 SD: not tracked. */
  readonly categoryTracked: boolean;
  /** Right-side helper / summary columns exist and are ignored (info). */
  readonly helperColumns: boolean;
  /** Built from a detected or confirmed column mapping (any project), not one of the six registered profiles. */
  readonly generic?: boolean;
  /** i134 MS: the MIDP document number is appended to Remarks. */
  readonly midpInRemarks?: boolean;
}

/** Fields every legacy profile must have a recognised column for. */
export const REQUIRED_LEGACY_FIELDS: readonly LegacyField[] = ['submittalRef', 'rev', 'dateSubmitted', 'dateReturned', 'status'];
