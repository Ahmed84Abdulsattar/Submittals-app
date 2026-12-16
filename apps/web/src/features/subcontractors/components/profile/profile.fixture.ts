import type {
  SdSubmittal,
  SubcontractorKpis,
  SubcontractorLogs,
  SubcontractorPerformance,
  SubcontractorProfile,
} from '@innovo/contracts';
import { kpis } from '@/shared/project/test-utils';

/** Figures of a subcontractor's page for its component tests: written out, never computed. */
const figures = (total: number, approvalRate: number | null): SubcontractorKpis => ({
  key: 'alfuttaim',
  name: 'Al Futtaim',
  total,
  approved: 2,
  underReview: 1,
  reviseOrRejected: 3,
  overdue: 0,
  approvalRate,
});

const progressOf = (submitted: number) => ({
  ...kpis.monthlyProgress,
  months: kpis.monthlyProgress.months.map((m) => ({ ...m, submitted })),
});

export const performance: SubcontractorPerformance = {
  firstTimeApproval: { count: 12, rate: 0.6, reviewed: 20 },
  rejection: { rate: 0.0183, target: 0.1, met: true },
  reviewRounds: { submitted: 28, average: 1.42 },
  ranking: { rank: 3, ranked: 12, sample: 30, minimum: 10 },
  wholeLog: { approvalRate: 0.55, firstTimeApprovalRate: 0.48, rejectionRate: 0.12, averageReviewRounds: 1.6 },
};

const none = { count: 0, rate: null };
export const logs: SubcontractorLogs = {
  key: 'alfuttaim',
  name: 'Al Futtaim',
  aliases: ['Al Futtaim', 'AL-FUTTAIM L.L.C.'],
  logs: [
    { logType: 'SD', projectCount: 2, tiles: kpis.tiles, performance },
    { logType: 'MS', projectCount: 1, tiles: { ...kpis.tiles, total: 8, approved: { count: 2, rate: 0.25 } }, performance: { ...performance, firstTimeApproval: { count: 1, rate: 0.5, reviewed: 2 } } },
    { logType: 'AB', projectCount: 0, tiles: { total: 0, approved: none, underReview: none, reviseOrRejected: none, overdue: none, lateVsPlan: none }, performance: null },
  ],
};

/** A row as the short lists read it (the other columns do not matter here). */
export const waiting = {
  id: 's9',
  projectId: 'p2',
  logType: 'SD',
  submittalRef: 'SD-ARC-009',
  rev: 1,
  title: 'Lobby ceiling',
  overdueDays: 12,
  daysUnderReview: 26,
  submissionDelayDays: null,
} as SdSubmittal;

export const profile: SubcontractorProfile = {
  key: 'alfuttaim',
  name: 'Al Futtaim',
  aliases: ['Al Futtaim', 'AL-FUTTAIM L.L.C.'],
  logType: 'SD',
  tiles: kpis.tiles,
  totals: figures(30, 0.4),
  performance,
  projects: [
    { projectId: 'p1', code: 'i128', name: 'Tower Residences', kpis: figures(20, 0.35), tiles: kpis.tiles },
    { projectId: 'p2', code: 'i125', name: 'Marina Heights', kpis: figures(10, 0.5), tiles: kpis.tiles },
  ],
  monthlyProgress: progressOf(5),
  progressByProject: [
    { projectId: 'p1', monthlyProgress: progressOf(3) },
    { projectId: 'p2', monthlyProgress: progressOf(2) },
  ],
};
