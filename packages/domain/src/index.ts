/**
 * @innovo/domain — pure business rules shared by the importer, the mock API (now) and the backend (later).
 * Rule: imports nothing outside this package (no npm packages, no other workspace packages). ADR-0005 (A5–A7).
 * Every rule takes the project settings and the report date (`today`) as parameters.
 */
export { ratio } from './ratio';
export {
  PROJECT_CODE_FORMAT,
  PROJECT_CODE_MAX_LENGTH,
  isPlaceholderProjectCode,
  newProjectCodeProblem,
  normalizeProjectCode,
  projectCodeKey,
  sameProjectCode,
  type NewProjectCodeProblem,
} from './project-code';
export {
  CorrectionReasonRequiredError,
  CorrectionStateError,
  DomainError,
  FieldNotCorrectableError,
  InvalidCorrectionValueError,
  InvalidDateError,
  MonthAlreadyClosedError,
  MonthNotClosedError,
  MonthNotEndedError,
  NothingToCloseError,
  ProjectNotActiveError,
  RecloseReasonRequiredError,
  UnknownStatusCodeError,
} from './errors';
export {
  addDays,
  addMonths,
  daysBetween,
  endOfMonth,
  isIsoDate,
  isIsoMonth,
  monthOf,
  monthsEnding,
} from './dates';
export type { IsoDate, IsoMonth } from './dates';

// Vocabulary and settings
export {
  CONSULTANT_CODES,
  KPI_CATEGORIES,
  LOCATION_NOT_SET,
  LOG_TYPES,
  NO_SUBCONTRACTOR,
  REVISION_STATES,
  STATUSES,
  UNKNOWN_CLASSIFICATION,
  templateKindOf,
  usesShopDrawingTemplate,
} from './codes';
export type {
  ConsultantCode,
  KpiCategory,
  LogType,
  OverdueSource,
  RevisionState,
  RowSource,
  Status,
  TemplateKind,
} from './codes';
export {
  categoryOf,
  hasLocations,
  isConsultantCode,
  statusDefinition,
  statusesIn,
} from './project';
export type {
  CategoryDefinition,
  DisciplineDefinition,
  LocationLists,
  MaterialItemDefinition,
  Project,
  ProjectSettings,
  ProjectStatus,
  StatusCodeDefinition,
} from './project';
export { CORRECTABLE_FIELDS, isCorrectableField } from './submittal';
export type {
  CorrectableField,
  CustomFieldValue,
  LegacyDrawing,
  SubmittalRow,
  SubmittalRowData,
} from './submittal';
export { ROW_WARNING_CODES } from './warnings';
export type { RowWarning, RowWarningCode } from './warnings';

// Corrections (ADR-0012)
export { CORRECTION_STATUSES } from './corrections/types';
export type {
  CorrectedField,
  Correction,
  CorrectionResolution,
  CorrectionStatus,
  CorrectionTransition,
  FieldValue,
} from './corrections/types';

// Evaluated rows, filters, KPIs, progress, snapshots
export type { Classification, DateRange, EvaluatedRow, KpiFilter } from './evaluate/types';
export type {
  BreakdownBar,
  CategoryCounts,
  CountWithRate,
  KpiSummary,
  KpiTiles,
  MonthlyProgress,
  MonthlyProgressPoint,
  Rate,
  RateBases,
  RejectionVsTarget,
  StatusByGroupRow,
  StatusShare,
  SubcontractorKpis,
} from './kpi/types';
export type {
  MonthCloseTrigger,
  MonthEndSnapshot,
  MonthEndSnapshotVersion,
  SnapshotRow,
  SourceFileStamp,
} from './snapshot/types';

// Rules (docs/05 §4)
export {
  LEGACY_STATUS_ALIASES,
  UNIFIED_STATUS_ALIASES,
  normaliseConsultantCode,
} from './rules/consultant-code';
export type { CodeNormalisation, StatusAliasTable } from './rules/consultant-code';
export { refKeyOf, revisionStateOf, revisionStatesOf, statusOf } from './rules/revision';
export {
  calculatedOverdueDays,
  clearCopyReminder,
  daysUnderReview,
  dueDateOf,
  overdueMissing,
  reviewPeriodOf,
  submissionDelay,
} from './rules/timing';
export { classificationOf, listKey } from './rules/classification';
export type { ClassificationResult } from './rules/classification';
export { disciplineSetProblems, fallbackDiscipline, resolveDiscipline } from './rules/discipline';
export type { DisciplineResolution, DisciplineSetProblem } from './rules/discipline';
export { assignRowKeys, rowKeyOf } from './rules/row-key';
export type { DuplicateOccurrence, RowKeyAssignment } from './rules/row-key';
export { combineDrawingRows, worstDrawingStatus } from './legacy/combine-drawings';
export type { CombinedDrawings } from './legacy/combine-drawings';

// Corrections (ADR-0012)
export { applyCorrections, isInEffect } from './corrections/apply';
export type { EffectiveRow } from './corrections/apply';
export {
  acceptExcel,
  keepCorrection,
  reconcileCorrections,
  withdrawCorrection,
} from './corrections/reconcile';
export type { CorrectionUpdate, Reconciliation } from './corrections/reconcile';
export {
  coerceFieldValue,
  fieldValueOf,
  sameFieldValue,
  validateCorrection,
} from './corrections/values';

// Evaluation, filters, KPIs, progress, snapshots
export { effectiveOverdueDays, evaluateRow, evaluateRows } from './evaluate/evaluate-rows';
export { locationKey, matchesDateRange, matchesFilter, subcontractorKey } from './evaluate/filter';
export { computeKpis, computePortfolioKpis, selectRows, summariseKpis } from './kpi/compute-kpis';
export type { KpiOptions, ProjectRows } from './kpi/compute-kpis';
export {
  computeSubcontractorKpis,
  computeSubcontractorProfile,
  subcontractorDirectory,
  summariseSubcontractors,
} from './kpi/subcontractors';
export type {
  IdentifiedProjectRows,
  SubcontractorDirectoryEntry,
  SubcontractorProfile,
  SubcontractorProjectKpis,
} from './kpi/subcontractors';
export { PROGRESS_MONTHS, computeMonthlyProgress, summariseProgress } from './kpi/progress';
export {
  mergeBars,
  mergeKpiSummaries,
  mergeProgress,
  mergeSubcontractors,
  summaryBar,
} from './kpi/merge';
export { buildMonthEndSnapshot, canCloseMonth, combineSnapshots } from './snapshot/build-snapshot';
export type { CombinedSnapshots, MonthEndSnapshotInput } from './snapshot/build-snapshot';
export {
  listedMonths,
  monthStateOf,
  monthStatusOf,
  nextSnapshotVersion,
  planMonthClose,
} from './snapshot/month-close';
export type {
  ClosedVersions,
  MonthCloseRequest,
  MonthState,
  MonthStatus,
  PlannedClose,
} from './snapshot/month-close';

// Seed: unified v1 defaults for the mock API, new projects and tests (rules never import it)
export {
  DEFAULT_REJECTION_TARGET,
  NEW_PROJECT_REVIEW_DAYS,
  UNIFIED_V1_DISCIPLINES,
  UNIFIED_V1_STATUS_CODES,
  defaultProjectSettings,
} from './seed/unified-v1';

// Issues (D57): fixed status and its transitions
export {
  INITIAL_ISSUE_STATUS,
  ISSUE_STATUSES,
  ISSUE_STATUS_TRANSITION_MESSAGE,
  IssueStatusTransitionError,
  canChangeIssueStatus,
  initialIssueStatus,
  issueStatusActionFor,
  nextIssueStatus,
} from './issue-status';
export type { IssueStatus, IssueStatusAction } from './issue-status';

// Attachments (security review M3): the bytes must really be the type of the extension (API and mock API)
export { checkFileContent, isUtf8, zipPartNames } from './file-content';
export type { ContentRefusal } from './file-content';
