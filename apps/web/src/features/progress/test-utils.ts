import { fireEvent, screen } from '@testing-library/react';
import type { MonthEndSnapshot, MonthStatus, SnapshotVersion } from '@innovo/contracts';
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

export const api = () => ({
  listMonths: () => Promise.resolve({ items: months }),
  getKpis: () => Promise.resolve(kpis),
  getSnapshot: (_p: string, month: string, query: { version?: number }) =>
    Promise.resolve(snapshotOf(month, query.version ?? 2)),
  listSnapshotVersions: () => Promise.resolve({ items: versions }),
});

export const VIEWER = ['kpis:read', 'snapshot:read'] as const;
