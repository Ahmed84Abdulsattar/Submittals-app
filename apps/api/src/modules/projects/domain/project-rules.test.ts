import { describe, expect, it } from 'vitest';
import { ProjectAlreadyApprovedError } from './errors';
import { assertApprovable, assertStatusChange, lastUpdateOf, summariseCounts, syncStateOf } from './project-rules';
import { ProjectStatusChangeNotAllowedError } from './errors';

describe('assertApprovable', () => {
  it('lets a pending project through and refuses an active one', () => {
    expect(() => assertApprovable({ id: 'p', status: 'PENDING' })).not.toThrow();
    expect(() => assertApprovable({ id: 'p', status: 'ACTIVE' })).toThrow(ProjectAlreadyApprovedError);
  });
});

describe('summariseCounts', () => {
  it('counts every latest row in the total and uses the shared ratio for the approval rate', () => {
    const counts = summariseCounts([
      { kpiCategory: 'APPROVED', rows: 6, overdueRows: 0 },
      { kpiCategory: 'APPROVED', rows: 2, overdueRows: 1 },
      { kpiCategory: 'UNDER_REVIEW', rows: 4, overdueRows: 3 },
      { kpiCategory: 'REJECTED', rows: 3, overdueRows: 0 },
      { kpiCategory: 'NOT_SUBMITTED', rows: 5, overdueRows: 0 },
      { kpiCategory: 'OTHER', rows: 2, overdueRows: 0 },
    ]);
    expect(counts).toEqual({
      total: 22,
      approved: 8,
      underReview: 4,
      reviseOrRejected: 3,
      overdue: 4,
      approvalRate: 8 / 22,
    });
  });

  it('has no approval rate (null, never 0 %) when there are no rows', () => {
    expect(summariseCounts([]).approvalRate).toBeNull();
    expect(summariseCounts([]).total).toBe(0);
  });
});

describe('syncStateOf', () => {
  it('is NEVER_SYNCED without finished runs (dry runs, discarded and running do not count)', () => {
    expect(syncStateOf([])).toBe('NEVER_SYNCED');
    expect(syncStateOf(['DRY_RUN', 'DISCARDED', 'RUNNING'])).toBe('NEVER_SYNCED');
  });

  it('ranks a hold above a failure above warnings', () => {
    expect(syncStateOf(['SUCCEEDED', 'SUCCEEDED'])).toBe('OK');
    expect(syncStateOf(['SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS'])).toBe('WARNINGS');
    expect(syncStateOf(['SUCCEEDED_WITH_WARNINGS', 'REJECTED'])).toBe('FAILED');
    expect(syncStateOf(['FAILED', 'NEEDS_CONFIRMATION'])).toBe('NEEDS_CONFIRMATION');
  });
});

describe('assertStatusChange', () => {
  it('allows ACTIVE <-> ARCHIVED and a no-op, refuses anything through PENDING', () => {
    expect(() => assertStatusChange('ACTIVE', 'ARCHIVED')).not.toThrow();
    expect(() => assertStatusChange('ARCHIVED', 'ACTIVE')).not.toThrow();
    expect(() => assertStatusChange('PENDING', 'PENDING')).not.toThrow();
    expect(() => assertStatusChange('PENDING', 'ACTIVE')).toThrow(ProjectStatusChangeNotAllowedError);
    expect(() => assertStatusChange('ACTIVE', 'PENDING')).toThrow(ProjectStatusChangeNotAllowedError);
  });
});

describe('lastUpdateOf', () => {
  const synced = new Date('2026-12-01T08:00:00.000Z');
  const uploaded = new Date('2026-12-10T08:00:00.000Z');

  it('is the import of the old-format log when no current-template file was read (never "Never")', () => {
    expect(lastUpdateOf(null, uploaded)).toBe('2026-12-10T08:00:00.000Z');
  });

  it('is the newer of the two, and null only when nothing was read', () => {
    expect(lastUpdateOf(synced, uploaded)).toBe('2026-12-10T08:00:00.000Z');
    expect(lastUpdateOf(uploaded, synced)).toBe('2026-12-10T08:00:00.000Z');
    expect(lastUpdateOf(synced, undefined)).toBe('2026-12-01T08:00:00.000Z');
    expect(lastUpdateOf(null, undefined)).toBeNull();
  });
});
