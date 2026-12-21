/**
 * @innovo/domain — pure business rules shared by the importer and the backend.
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
  ReturnedBeforeSubmittedError,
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

export {
  CONSULTANT_CODES,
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
  statusDefinition,
} from './project';
export type {
  CategoryDefinition,
  DisciplineDefinition,
  LocationLists,
  SubcontractorAlias,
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
  CountWithRate,
  KpiSummary,
  KpiTiles,
  OverdueAgeCount,
  MonthlyProgress,
  MonthlyProgressPoint,
  Rate,
  RateBases,
  RejectionVsTarget,
  StatusByCategoryRow,
  StatusByGroupRow,
  StatusShare,
  SubcontractorKpis,
} from './kpi/types';
export type {
  MonthCloseTrigger,
  MonthEndSnapshot,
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
export { countLatest, refKeyOf, revisionStateOf, revisionStatesOf, statusOf } from './rules/revision';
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
export { assertDatesInOrder } from './corrections/date-order';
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
export { matchesFlags, overdueAgeOf, type RegisterFlags } from './rules/register-flags';
export { LOOK_AHEADS, type LookAhead } from './rules/look-ahead';
export { OVERDUE_AGES, isOverdueWithin, type OverdueAge } from './rules/overdue-age';
export { effectiveOverdueDays, evaluateRow, evaluateRows } from './evaluate/evaluate-rows';
export { locationKey, matchesDateRange, matchesFilter, rangeDateOf } from './evaluate/filter';
export { subcontractorKey } from './rules/subcontractor-key';
// The order of text in the register, the same in SQL and in code (ADR-0029 R1)
export { compareSortKeys, sortKeyOf } from './rules/sort-key';
// Names merged by an admin (ADR-0015 A2)
export {
  SubcontractorMergeConflictError,
  SubcontractorMergeInvalidError,
  planSubcontractorMerge,
  resolveSubcontractorKey,
  subcontractorIdentities,
} from './rules/subcontractor-alias';
export type { SubcontractorIdentity } from './rules/subcontractor-alias';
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
export { MIN_RANKED_SUBMITTALS, computeSubcontractorPerformance } from './kpi/subcontractor-performance';
export type {
  FirstTimeApproval,
  ReviewRounds,
  SubcontractorPerformance,
  SubcontractorRanking,
  WholeLogFigures,
} from './kpi/subcontractor-performance';
export { combineSubcontractorLogs, subcontractorLogPart } from './kpi/subcontractor-logs';
export type { SubcontractorLog, SubcontractorLogPart, SubcontractorLogs } from './kpi/subcontractor-logs';
export { computePackageKpis } from './kpi/packages';
export type { PackageBreakdown, PackageCounts, PackageKpis } from './kpi/packages';
export { PROGRESS_MONTHS, computeMonthlyProgress, summariseProgress } from './kpi/progress';
export {
  mergeBars,
  mergeKpiSummaries,
  mergeProgress,
  mergeSubcontractors,
  summaryBar,
} from './kpi/merge';
// KPI digest per log (ADR-0030): the same results from stored counts, merged in project order
export { KPI_DIGEST_REVISION, isUnfiltered } from './kpi/digest';
export type {
  DigestBucket,
  KpiDigest,
  MonthCounts,
  ProjectDigest,
  ReviewDigest,
  SubcontractorBucket,
  SubcontractorFigures,
} from './kpi/digest';
export { digestOf, digestOfEvaluated } from './kpi/digest-build';
export { kpiSummaryOfDigests, monthlyProgressOfDigests, subcontractorKpisOfDigests } from './kpi/digest-summary';
export { reviewTimesOfDigests } from './kpi/digest-reviews';
export {
  subcontractorDirectoryOfDigests,
  subcontractorLogPartOfDigests,
  subcontractorPerformanceOfDigests,
  subcontractorProfileOfDigests,
} from './kpi/digest-subcontractors';
export { tilesOf } from './kpi/tally';
// Written month-end report (ADR-0010 A4): draft on the 1st, confirm or automatic freeze
export {
  EMPTY_REPORT_TEXT,
  MONTH_REPORT_CONFIRM_DAYS,
  assertReportTextChange,
  autoFreezeDateOf,
  draftMonthOf,
  hasReportText,
  isAutoFreezeDue,
  isAutoFreezeLate,
  lastConfirmDayOf,
  issuesOfMonth,
  monthReadiness,
} from './snapshot/month-report';
export type {
  DatedIssue,
  MonthCheck,
  MonthCheckId,
  MonthReadinessInput,
  MonthReportText,
} from './snapshot/month-report';
export { rowsAsAt } from './snapshot/as-at';
export { buildMonthEndSnapshot, canCloseMonth, combineSnapshots, draftTiles } from './snapshot/build-snapshot';
export type { CombinedSnapshots, MonthEndSnapshotInput } from './snapshot/build-snapshot';
export {
  listedMonths,
  monthStateOf,
  monthStatusOf,
  nextSnapshotVersion,
  baselineMonths,
  planMonthClose,
} from './snapshot/month-close';
export type {
  ClosedVersions,
  MonthCloseRequest,
  MonthState,
  MonthStatus,
  PlannedClose,
} from './snapshot/month-close';

// Seed: unified v1 defaults for new projects and tests (rules never import it)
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
export { groupIssuesByCategory } from './issue-categories';
export type { IssueCategoryCount, IssueCategoryGroup } from './issue-categories';

// Lessons learned: the app's own workflow
export * from './workflows';
export * from './insights';

// How current the figures are: age of the Excel, health of the SharePoint sync
export { LATE_POLL_INTERVALS, excelAgeOf, syncHealthOf } from './file-health';
export type { ExcelAge, SyncHealth, SyncHealthInput } from './file-health';

// The figures Excel saved on its Dashboard sheet beside the app's own (ADR-0027)
export { DASHBOARD_FIGURES, NO_DASHBOARD_VALUES, compareWithDashboard, dashboardValuesOf } from './dashboard-check';
export type {
  DashboardCheck, DashboardComparison, DashboardFigure, DashboardFigures, DashboardResult, DashboardValues,
} from './dashboard-check';

// Attachments (security review M3): the bytes must really be the type of the extension
export { checkFileContent, isUtf8, zipPartNames } from './file-content';
export type { ContentRefusal } from './file-content';
export { fieldChangesOf } from './history/field-changes';
export type { FieldChange } from './history/field-changes';
export { holderStages } from './history/holders';
export type { Holder, HolderStage, RevisionDates } from './history/holders';
