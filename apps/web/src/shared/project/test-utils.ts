import {
  LOG_TYPES,
  type BreakdownBar,
  type KpiSummary,
  type KpiTiles,
  type MonthlyProgressPoint,
  type Project,
  type ProjectSummary,
  type StatusCodeDefinition,
} from '@innovo/contracts';
import type { ApiClient } from '../api';

const statusCodes: StatusCodeDefinition[] = [
  {
    code: 'A',
    description: 'Approved',
    nextAction: null,
    category: 'APPROVED',
    inDistribution: true,
  },
  {
    code: 'B',
    description: 'Approved as Noted',
    nextAction: null,
    category: 'APPROVED',
    inDistribution: true,
  },
  {
    code: 'C',
    description: 'Revise and Resubmit',
    nextAction: null,
    category: 'REJECTED',
    inDistribution: true,
  },
  {
    code: 'UR',
    description: 'Under Review',
    nextAction: null,
    category: 'UNDER_REVIEW',
    inDistribution: true,
  },
  {
    code: 'NS',
    description: 'Not Submitted',
    nextAction: null,
    category: 'NOT_SUBMITTED',
    inDistribution: true,
  },
];

export const project: Project = {
  id: 'p1',
  code: 'i128',
  name: 'Project i128',
  client: null,
  consultant: null,
  mainContractor: null,
  reviewDaysRev0: 14,
  reviewDaysResubmission: 7,
  status: 'ACTIVE',
  sourceFiles: { SD: null, MS: null, AB: null, legacy: [] },
  excelAge: { SD: null, MS: null, AB: null },
  dashboardCheck: { SD: null, MS: null, AB: null },
  lastSyncedAt: null,
  memberIds: [],
  settings: { statusCodes, rejectionTarget: 0.1, excelAgeWarningDays: 7 },
  image: null,
};

/** The project-list row of a project (all figures zero: the list is only used to pick the project). */
export function summaryOf(p: Project): ProjectSummary {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    client: p.client,
    status: p.status,
    lastSyncedAt: p.lastSyncedAt,
    syncStatus: 'OK',
    logType: 'SD',
    logTypes: LOG_TYPES.filter((t) => p.sourceFiles[t] !== null),
    total: 0,
    approved: 0,
    underReview: 0,
    reviseOrRejected: 0,
    overdue: 0,
    approvalRate: null,
    image: p.image,
  };
}

/** Rates in fixtures are written out, never computed: the UI only displays what the API sends. */
const tiles: KpiTiles = {
  total: 1695,
  approved: { count: 1614, rate: 0.9522 },
  underReview: { count: 50, rate: 0.0295 },
  reviseOrRejected: { count: 31, rate: 0.0183 },
  overdue: { count: 12, rate: 0.24 },
  lateVsPlan: { count: 0, rate: null },
};

const disciplineBar: BreakdownBar = {
  key: 'ARC',
  label: 'Architectural',
  total: 100,
  approved: { count: 90, rate: 0.9 },
  underReview: { count: 5, rate: 0.05 },
  reviseOrRejected: { count: 5, rate: 0.05 },
  notSubmitted: { count: 0, rate: 0 },
  other: { count: 0, rate: 0 },
  overdue: { count: 1, rate: 0.2 },
  withConsultant: 5,
};

/** [month, submitted, approved, cumulative submitted, cumulative approved]: the API's 12-month window up to October 2026. */
const PROGRESS: readonly (readonly [string, number, number, number, number])[] = [
  ['2025-11', 3, 1, 3, 1],
  ['2025-12', 5, 3, 8, 4],
  ['2026-01', 4, 3, 12, 7],
  ['2026-02', 6, 4, 18, 11],
  ['2026-03', 8, 5, 26, 16],
  ['2026-04', 5, 4, 31, 20],
  ['2026-05', 7, 5, 38, 25],
  ['2026-06', 6, 5, 44, 30],
  ['2026-07', 9, 6, 53, 36],
  ['2026-08', 4, 3, 57, 39],
  ['2026-09', 6, 4, 63, 43],
  ['2026-10', 5, 4, 68, 47],
];
const progressMonths: MonthlyProgressPoint[] = PROGRESS.map(([month, submitted, approved, cumulativeSubmitted, cumulativeApproved]) => ({
  month,
  submitted,
  approved,
  cumulativeSubmitted,
  cumulativeApproved,
  cumulativeApprovalRate: cumulativeApproved / cumulativeSubmitted,
}));

export const kpis: KpiSummary = {
  scope: { projectIds: ['p1'], filters: {} },
  reportDate: '2026-10-20',
  tiles,
  bases: { total: 1695, withConsultant: 50, notSubmitted: 0 },
  approvalRate: 0.9522,
  rejection: { rate: 0.0183, target: 0.1, met: true },
  statusDistribution: [
    { status: 'A', description: 'Approved', count: 0, rate: 0, category: 'APPROVED' },
    { status: 'B', description: 'Approved as Noted', count: 1614, rate: 0.9522, category: 'APPROVED' },
    { status: 'C', description: 'Revise and Resubmit', count: 31, rate: 0.0183, category: 'REJECTED' },
    { status: 'D', description: 'Rejected', count: 0, rate: 0, category: 'REJECTED' },
    { status: 'UR', description: 'Under Review', count: 50, rate: 0.0295, category: 'UNDER_REVIEW' },
  ],
  statusCounts: { A: 0, B: 1614, C: 31, D: 0, E: 0, TR: 0, UR: 50, NS: 0 },
  revisionStates: { L: 1695, S: 200, X: 0 },
  byDiscipline: [disciplineBar],
  byGroup: [],
  byCategory: [],
  bySubcontractor: [],
  byLocation2: [],
  statusByGroup: [],
  statusByCategory: [],
  clearCopyReminders: 0,
  subcontractors: [
    {
      key: 'acme',
      name: 'Acme Facades',
      total: 40,
      approved: 30,
      underReview: 6,
      reviseOrRejected: 4,
      overdue: 2,
      approvalRate: 0.75,
    },
    {
      key: 'none',
      name: 'Not assigned',
      total: 0,
      approved: 0,
      underReview: 0,
      reviseOrRejected: 0,
      overdue: 0,
      approvalRate: null,
    },
  ],
  monthlyProgress: { reportMonth: '2026-10', months: progressMonths },
  reviewTimes: null,
  byProject: [],
  fileLastSavedAt: null,
};

const zero = { count: 0, rate: null };

export const emptyKpis: KpiSummary = {
  ...kpis,
  tiles: {
    total: 0,
    approved: zero,
    underReview: zero,
    reviseOrRejected: zero,
    overdue: zero,
    lateVsPlan: zero,
  },
  statusDistribution: [],
  byDiscipline: [],
  subcontractors: [],
};

/** An ApiClient where only the methods a test cares about exist; calling anything else fails the test loudly. */
export function mockClient(overrides: Partial<ApiClient>): ApiClient {
  return new Proxy(overrides, {
    get(target, prop: string) {
      const value = target[prop as keyof ApiClient];
      if (value === undefined) throw new Error(`Unexpected ApiClient call: ${prop}`);
      return value;
    },
  }) as ApiClient;
}

/** The project list and detail calls every screen makes, for the given projects. */
export function projectMethods(projects: readonly Project[] = [project]): Partial<ApiClient> {
  return {
    listProjects: () => Promise.resolve({ items: projects.map(summaryOf) }),
    getProject: (id) => {
      const found = projects.find((p) => p.id === id);
      return found ? Promise.resolve(found) : Promise.reject(new Error(`No project ${id}`));
    },
  };
}
