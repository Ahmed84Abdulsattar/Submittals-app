/** Row rules of the unified templates (docs/05 section 4): codes, revisions, timing, classification, names. */
export {
  LEGACY_STATUS_ALIASES,
  UNIFIED_STATUS_ALIASES,
  normaliseConsultantCode,
} from './consultant-code';
export type { CodeNormalisation, StatusAliasTable } from './consultant-code';
export {
  countLatest,
  refKeyOf,
  revisionStateOf,
  revisionStatesOf,
  statusOf,
  submittalKeyOf,
  type SubmittalRefOf,
} from './revision';
export {
  calculatedOverdueDays,
  clearCopyReminder,
  daysUnderReview,
  dueDateOf,
  overdueMissing,
  reviewPeriodOf,
  submissionDelay,
} from './timing';
export { classificationOf, listKey } from './classification';
export type { ClassificationResult } from './classification';
export { disciplineSetProblems, fallbackDiscipline, resolveDiscipline } from './discipline';
export type { DisciplineResolution, DisciplineSetProblem } from './discipline';
export { assignRowKeys, rowKeyOf } from './row-key';
export type { DuplicateOccurrence, RowKeyAssignment } from './row-key';
export { matchesFlags, overdueAgeOf, type RegisterFlags } from './register-flags';
// What comes next (docs/05 section 16)
export { LOOK_AHEADS, isAhead, nextStepOf, type LookAhead, type NextStep } from './look-ahead';
export { OVERDUE_AGES, isOverdueWithin, type OverdueAge } from './overdue-age';
export { NO_SUBCONTRACTOR_KEY, subcontractorKey } from './subcontractor-key';
// The order of text in the register, the same in SQL and in code (ADR-0029 R1)
export { compareSortKeys, sortKeyOf } from './sort-key';
// Names merged by an admin (ADR-0015 A2)
export {
  SubcontractorMergeConflictError,
  SubcontractorMergeInvalidError,
  planSubcontractorMerge,
  resolveSubcontractorKey,
  subcontractorIdentities,
} from './subcontractor-alias';
export type { SubcontractorIdentity } from './subcontractor-alias';
// What needs putting right (docs/05 section 18)
export { checkRows } from './data-checks';
export type { CheckableRow, DataCheckId, DataCheckItem, DataCheckResult } from './data-checks';
export { lookAlikeSubcontractors, type LookAlike } from './look-alike';
