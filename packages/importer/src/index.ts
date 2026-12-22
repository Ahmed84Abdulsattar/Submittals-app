/**
 * @innovo/importer — Excel (.xlsx) to validated domain records.
 * Pure: no database, no network, no framework. Runs in Node (backend, worker thread).
 */
export { importUnified } from './unified/import-unified';
export type { ImportSummary, ImportedRecord, UnifiedImportOptions, UnifiedImportResult } from './unified/import-unified';
export type {
  FileRejection, FileWarning, FileWarningCode, ProjectHeader, RejectionCode, ReviewDays, SkipReason, SkippedRow,
} from './unified/types';
export { payloadHashOf, promoteAccepted, reviewKeyOf, reviewKeyOfRow } from './unified/review';
export type { AcceptedRecord, ReviewDecision, ReviewRow } from './unified/review';
export { UNIFIED_AB_V1, UNIFIED_MS_V1, UNIFIED_PROFILES, UNIFIED_SD_V1 } from './unified/profiles';
export { logSheetOf } from './unified/file-checks';
export type { DashboardSheetSpec, FieldSpec, LegacyLogType, LogType, MappingProfile, UnifiedField } from './unified/profile';
export { BUILTIN_LISTS } from './unified/lists';
export type { ReferenceLists, StatusEntry } from './unified/lists-types';
export { DEFAULT_REJECTION_TARGET } from '@innovo/domain';
export { projectSettingsFromImport } from './unified/settings';
export { dashboardFiguresOf } from './unified/dashboard-sheet';
export type { DashboardFiguresInput } from './unified/dashboard-sheet';
export { MAX_IMPORT_BYTES, MAX_ROWS_PER_SHEET, IMPORT_LIMIT_CODES, ImportLimitError } from './limits';
export type { ImportLimitCode } from './limits';
export type { WorkbookInput } from './sheet-reader';
export { importLegacy } from './legacy/import-legacy';
export type { LegacyImportOptions, LegacyImportResult, LegacyImportSummary } from './legacy/import-legacy';
export { buildUnifiedWorkbook, asText, columnLetters } from './unified/write-workbook';
export type { FixtureRow, FixtureValue, FixtureWorkbookSpec, TextCell } from './unified/write-workbook';
export { writePlainWorkbook, writeWorkbook } from './write-sheets';
export type { CellValue, ColumnKind, ColumnSpec, MetaLine, PlainSheet, PlainValue, SheetSpec, TypedCell, WorkbookOptions } from './write-sheets';
export { CORRECTION_STATE_NAMES, columnTitleOf, correctionsSheet } from './corrections-sheet';
export type { CorrectionLine } from './corrections-sheet';
export { LEGACY_PROFILES } from './legacy/profiles';
export type { LegacyProfile } from './legacy/legacy-types';
export { planSync } from './sync/plan-sync';
export { diffRows, rowContentKey } from './sync/diff-rows';
export type { DiffRecord, RowDiff, RowPair } from './sync/diff-rows';
export type {
  HoldThresholds, PlanInput, PlanOptions, PlannedChange, PlannedHold, PreviousRow, SyncHoldCode, SyncPlan,
} from './sync/plan-sync';
export { importLegacyAuto, detectLegacy } from './legacy/generic/import-generic';
export type { LegacyAutoOptions, LegacyAutoResult, LegacyDetection } from './legacy/generic/import-generic';
export { customProfileId, profileFromMapping, proposedMapping } from './legacy/generic/mapping';
export type { LegacyMapping } from './legacy/generic/mapping';
export type { DetectedSheet, DetectedColumn } from './legacy/generic/detect';
export type { LegacyField } from './legacy/legacy-types';
export { FIELD_LABELS as LEGACY_FIELD_LABELS, CORE_REQUIRED as LEGACY_CORE_REQUIRED } from './legacy/generic/synonyms';
export { detectFile, projectCodeInFileName } from './detect-file';
export type { CodeSource, FileDetection } from './detect-file';
export { workbookSheets } from './workbook-sheets';
export type { WorkbookSheetInfo } from './workbook-sheets';
