/** Month-end reports (ADR-0010 A4): frozen snapshots, drafted on the 1st, confirmed or frozen automatically. */
export type { MonthCloseTrigger, MonthEndSnapshot, SnapshotRow, SourceFileStamp } from './types';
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
} from './month-report';
export type { DatedIssue, MonthCheck, MonthCheckId, MonthReadinessInput, MonthReportText } from './month-report';
export { rowsAsAt } from './as-at';
export { buildMonthEndSnapshot, canCloseMonth, combineSnapshots, draftTiles } from './build-snapshot';
export type { CombinedSnapshots, MonthEndSnapshotInput } from './build-snapshot';
export {
  listedMonths,
  monthStateOf,
  monthStatusOf,
  nextSnapshotVersion,
  baselineMonths,
  planMonthClose,
} from './month-close';
export type { ClosedVersions, MonthCloseRequest, MonthState, MonthStatus, PlannedClose } from './month-close';
// A month against the closed month before it (docs/05 section 17)
export {
  isRateFigure,
  monthChange,
  monthFigureChangeOf,
  previousClosedMonth,
  type MonthFigure,
  type MonthFigureChange,
  type MonthFigureId,
} from './month-change';
