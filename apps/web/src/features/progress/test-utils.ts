import { fireEvent, screen } from '@testing-library/react';
import type { MonthChange, MonthEndSnapshot, MonthReport, MonthStatus, SnapshotVersion } from '@innovo/contracts';
import { kpis } from '@/shared/project/test-utils';

/** Fixtures of the Progress screen tests: four months, a closed August with two versions. */
export const months: MonthStatus[] = [
  { month: '2026-10', state: 'LIVE', latestVersion: null },
  { month: '2026-09', state: 'NOT_CLOSED', latestVersion: null },
  { month: '2026-08', state: 'CLOSED', latestVersion: 2 },
  { month: '2026-07', state: 'CLOSED', latestVersion: 1 },
];

const closedBy = { id: 'u1', name: 'Sara Admin' };

export const versions: SnapshotVersion[] = [
  { projectId: 'p1', logType: 'SD', month: '2026-08', version: 1, trigger: 'CLOSE', reason: null, closedAt: '2026-09-01T08:00:00.000Z', closedBy },
  { projectId: 'p1', logType: 'SD', month: '2026-08', version: 2, trigger: 'RECLOSE', reason: 'Consultant returned late files', closedAt: '2026-09-05T08:00:00.000Z', closedBy },
];

export function snapshotOf(month: string, version: number): MonthEndSnapshot {
  const base = versions.find((v) => v.version === version) ?? versions[0];
  if (!base) throw new Error('fixture has no versions');
  return {
    ...base,
    month,
    reportDate: `${month}-31`,
    rejectionTarget: 0.1,
    reviewDaysRev0: 14,
    reviewDaysResubmission: 7,
    kpis,
    subcontractors: kpis.subcontractors,
    monthlyProgress: {
      reportMonth: month,
      months: [{ month, submitted: 12, approved: 9, cumulativeSubmitted: 100, cumulativeApproved: 80, cumulativeApprovalRate: 0.8 }],
    },
    sourceFiles: [{ id: 'f1', eTag: null, lastSavedAt: '2026-08-31T16:45:00.000Z' }],
  };
}

/** The months live in a popover: open it from the selector button, then read the list. */
export async function monthsList() {
  fireEvent.click(await screen.findByRole('button', { name: /, choose a month$/ }));
  return screen.findByRole('list', { name: 'Months' });
}

const sep = { id: 'p1', code: 'i128', name: 'Project i128' };

const change: MonthChange = {
  previousMonth: '2026-08',
  figures: [
    { id: 'TOTAL', before: 10, now: 14, change: 4 },
    { id: 'OVERDUE', before: 3, now: 3, change: 0 },
    { id: 'APPROVAL_RATE', before: 0.25, now: 0.4, change: 0.15 },
  ],
};

/** September of i128 as a draft: one warning, one issue, no notes. */
export const draftReport: MonthReport = {
  project: sep,
  month: '2026-09',
  state: 'DRAFT',
  text: { technicalIssues: '', actionsTaken: '', impactNotes: '' },
  issues: [
    { id: 'i1', type: 'CONCERN', title: 'Curtain wall brackets late', category: 'Procurement', raisedOn: '2026-09-04', closedOn: '2026-09-20', resolution: 'Second supplier', actionsTaken: null },
  ],
  checklist: [
    { id: 'FILE_SAVED_AFTER_MONTH_END', ok: true, logType: 'SD', count: null },
    { id: 'NO_CONFLICTS', ok: true, logType: null, count: 0 },
    { id: 'ROWS_REVIEWED', ok: false, logType: null, count: 3 },
    { id: 'REPORT_WRITTEN', ok: false, logType: null, count: null },
  ],
  logs: [{ logType: 'SD', closedVersion: null, tiles: kpis.tiles, change }],
  autoFreezeOn: '2026-10-06',
  versions: [],
};

/** The same month once the admin confirmed it. */
export const frozenReport: MonthReport = {
  ...draftReport,
  state: 'FROZEN',
  text: { technicalIssues: 'Brackets arrived late.', actionsTaken: '', impactNotes: '' },
  logs: [{ logType: 'SD', closedVersion: 1, tiles: null, change }],
  autoFreezeOn: null,
  versions: [{ version: 1, trigger: 'CLOSE', reason: null, frozenAt: '2026-10-02T08:00:00.000Z', frozenBy: closedBy }],
};

export const api = () => ({
  getMonthReport: () => Promise.resolve(frozenReport),
  listMonths: () => Promise.resolve({ items: months }),
  getKpis: () => Promise.resolve(kpis),
  getSnapshot: (_p: string, month: string, query: { version?: number }) =>
    Promise.resolve(snapshotOf(month, query.version ?? 2)),
  listSnapshotVersions: () => Promise.resolve({ items: versions }),
});

export const VIEWER = ['kpis:read', 'snapshot:read'] as const;
