/** KPIs (docs/05 section 5): the one place they are computed; from rows, or from the stored digests (ADR-0030). */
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
  StatusDistributionShare,
  StatusShare,
  SubcontractorKpis,
} from './types';
export { selectRows } from './select';
export type { KpiOptions, ProjectRows } from './select';
export { computeKpis, computePortfolioKpis, summariseKpis } from './compute-kpis';
export {
  computeSubcontractorKpis,
  computeSubcontractorProfile,
  subcontractorDirectory,
  summariseSubcontractors,
} from './subcontractors';
export type {
  IdentifiedProjectRows,
  SubcontractorDirectoryEntry,
  SubcontractorLog,
  SubcontractorLogPart,
  SubcontractorLogs,
  SubcontractorProfile,
  SubcontractorProjectKpis,
} from './subcontractor-types';
export {
  MIN_RANKED_SUBMITTALS,
  computeSubcontractorPerformance,
  subcontractorPerformanceOfDigests,
} from './subcontractor-performance';
export type {
  FirstTimeApproval,
  ReviewRounds,
  SubcontractorPerformance,
  SubcontractorRanking,
  WholeLogFigures,
} from './subcontractor-performance';
export { combineSubcontractorLogs, subcontractorLogPart } from './subcontractor-logs';
export { computePackageKpis } from './packages';
export type { PackageBreakdown, PackageCounts, PackageKpis } from './packages';
export { PROGRESS_MONTHS, computeMonthlyProgress, summariseProgress } from './progress';
export { computeReviewTimes, reviewTimesOfDigests } from './review-times';
export type { DisciplineReviewTime, ReviewTime, ReviewTimes, RevisionReviewTime } from './review-times';
export { mergeBars, mergeKpiSummaries, mergeProgress, mergeSubcontractors, summaryBar } from './merge';
// KPI digest per log (ADR-0030): the same results from stored counts, merged in project order
export { KPI_DIGEST_REVISION, isUnfiltered } from './digest';
export type {
  DigestBucket,
  KpiDigest,
  MonthCounts,
  ProjectDigest,
  ReviewDigest,
  SubcontractorBucket,
  SubcontractorFigures,
} from './digest';
export { digestOf, digestOfEvaluated } from './digest-build';
export { kpiSummaryOfDigests, monthlyProgressOfDigests, subcontractorKpisOfDigests } from './digest-summary';
export {
  subcontractorDirectoryOfDigests,
  subcontractorLogPartOfDigests,
  subcontractorProfileOfDigests,
} from './digest-subcontractors';
export { tilesOf } from './tally';
