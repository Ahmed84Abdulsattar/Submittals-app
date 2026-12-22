/**
 * @innovo/domain — pure business rules shared by the importer and the backend.
 * Rule: imports nothing outside this package (no npm packages, no other workspace packages). ADR-0005 (A5–A7).
 * Every rule takes the project settings and the report date (`today`) as parameters. Each area has its own barrel.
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
  MS_PER_DAY,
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
  LOG_TYPE_NAMES,
  LOG_TYPE_SINGULAR_NAMES,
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
export { categoryOf, hasLocations, statusDefinition } from './project';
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
export { CORRECTABLE_FIELDS, isCorrectableField, titleOfRow } from './submittal';
export type {
  CorrectableField,
  CustomFieldValue,
  LegacyDrawing,
  SubmittalRow,
  SubmittalRowData,
} from './submittal';
export { ROW_WARNING_CODES } from './warnings';
export type { RowWarning, RowWarningCode } from './warnings';

// Row rules (docs/05 §4), evaluation and filters, corrections (ADR-0012)
export * from './rules';
export * from './evaluate';
export * from './corrections';
export { combineDrawingRows, worstDrawingStatus } from './legacy/combine-drawings';
export type { CombinedDrawings } from './legacy/combine-drawings';

// KPIs, month-end reports, what moved
export * from './kpi';
export * from './snapshot';
export * from './history';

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

// How current the figures are: age of the Excel, health of the SharePoint sync
export { LATE_POLL_INTERVALS, excelAgeOf, syncHealthOf } from './file-health';
export type { ExcelAge, SyncHealth, SyncHealthInput } from './file-health';

// The figures Excel saved on its Dashboard sheet beside the app's own (ADR-0027)
export { DASHBOARD_FIGURES, NO_DASHBOARD_VALUES, compareWithDashboard, dashboardValuesOf } from './dashboard-check';
export type {
  DashboardCheck, DashboardComparison, DashboardFigure, DashboardFigures, DashboardResult, DashboardValues,
} from './dashboard-check';

// Attachments and photos: the bytes must really be the type of the extension
export { FILE_SIGNATURES, checkFileContent, isUtf8, startsWithBytes, zipPartNames } from './file-content';
export type { ContentRefusal } from './file-content';
