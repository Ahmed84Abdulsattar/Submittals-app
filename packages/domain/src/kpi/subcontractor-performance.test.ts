import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from '../__tests__/builders';
import type { SubmittalRowData } from '../submittal';
import type { ProjectRows } from './compute-kpis';
import { combineSubcontractorLogs, subcontractorLogPart } from './subcontractor-logs';
import { MIN_RANKED_SUBMITTALS, computeSubcontractorPerformance } from './subcontractor-performance';

const settings = unifiedSettings();
const today = '2026-12-15';
const sdOnly = { today, filter: { logTypes: ['SD' as const] } };

type Code = SubmittalRowData['consultantCode'];

/** One revision, submitted in October unless told otherwise. */
const rev = (
  subcontractor: string | null,
  submittalRef: string,
  n: number,
  consultantCode: Code,
  extra: Partial<SubmittalRowData> = {},
): SubmittalRowData =>
  row({ submittalRef, rev: n, subcontractor, consultantCode, dateSubmitted: '2026-10-05', ...extra });

/** `total` submittals at Rev 0, the first `approved` of them A, the others C. */
const batch = (name: string, prefix: string, total: number, approved: number): SubmittalRowData[] =>
  Array.from({ length: total }, (_, i) => rev(name, `${prefix}-${String(i)}`, 0, i < approved ? 'A' : 'C'));

const project = (rows: SubmittalRowData[], rejectionTarget = 0.1): ProjectRows => ({
  rows,
  settings: { ...settings, rejectionTarget },
});

describe('first-time approval and review rounds', () => {
  const p = project([
    rev('Alpha', 'A-1', 0, 'A'),
    rev('Alpha', 'A-2', 0, 'C', { dateSubmitted: '2026-08-01' }),
    rev('Alpha', 'A-2', 1, 'D', { dateSubmitted: '2026-09-01' }),
    rev('Alpha', 'A-2', 2, 'B'),
    rev('Alpha', 'A-3', 0, null),
    rev('Alpha', 'A-4', 0, null, { dateSubmitted: null, plannedSubmissionDate: '2026-11-01' }),
    rev('Alpha', 'A-5', 0, 'E'),
  ]);

  it('counts the Rev 0 answers of their submittals, out of those answered with a verdict', () => {
    // A-1 approved, A-2 rejected at Rev 0; A-3 unanswered, A-4 not sent and A-5 (E) are no verdict.
    expect(computeSubcontractorPerformance([p], 'alpha', sdOnly)?.firstTimeApproval).toEqual({
      count: 1,
      rate: 0.5,
      reviewed: 2,
    });
  });

  it('averages the rounds over the submittals sent at least once', () => {
    // A-1: 1, A-2: 3, A-3: 1, A-5: 1; A-4 was never sent.
    expect(computeSubcontractorPerformance([p], 'alpha', sdOnly)?.reviewRounds).toEqual({ submitted: 4, average: 1.5 });
  });

  it('looks at every revision of the submittals in a date range, not only at the ones dated in it', () => {
    const october = { today, filter: { ...sdOnly.filter, dateRange: { from: '2026-10-01', to: '2026-10-31' } } };
    const found = computeSubcontractorPerformance([p], 'alpha', october);
    expect(found?.firstTimeApproval.reviewed).toBe(2);
    expect(found?.reviewRounds.average).toBe(1.5);
  });

  it('a planned resubmission is not a round yet, and a terminated revision never counts', () => {
    const rows = project([
      rev('Beta', 'B-1', 0, 'C'),
      rev('Beta', 'B-1', 1, null, { dateSubmitted: null, plannedSubmissionDate: '2027-01-10' }),
      rev('Beta', 'B-2', 0, 'TR'),
    ]);
    const beta = computeSubcontractorPerformance([rows], 'beta', sdOnly);
    expect(beta?.reviewRounds).toEqual({ submitted: 1, average: 1 });
    expect(beta?.firstTimeApproval).toEqual({ count: 0, rate: 0, reviewed: 1 });
  });

  it('does not answer for a Rev 0 sent by someone else, nor mix the same reference of two projects', () => {
    const one = project([rev('Other', 'X-1', 0, 'C'), rev('Gamma', 'X-1', 1, 'A')]);
    const two = project([rev('Gamma', 'X-1', 0, 'A')]);
    const gamma = computeSubcontractorPerformance([one, two], 'gamma', sdOnly);
    expect(gamma?.firstTimeApproval).toEqual({ count: 1, rate: 1, reviewed: 1 });
    expect(gamma?.reviewRounds).toEqual({ submitted: 2, average: 1.5 });
  });

  it('has no rate without a base', () => {
    const waiting = project([rev('Delta', 'D-1', 0, null, { dateSubmitted: null, plannedSubmissionDate: '2026-11-01' })]);
    const delta = computeSubcontractorPerformance([waiting], 'delta', sdOnly);
    expect(delta?.firstTimeApproval).toEqual({ count: 0, rate: null, reviewed: 0 });
    expect(delta?.reviewRounds).toEqual({ submitted: 0, average: null });
  });
});

describe('rejection against the target', () => {
  it('uses the target of the projects they work on; none when these differ', () => {
    const strict = project(batch('Alpha', 'A', 10, 9), 0.05);
    const loose = project(batch('Alpha', 'L', 10, 9), 0.2);
    const elsewhere = project(batch('Beta', 'B', 10, 9), 0.3);
    expect(computeSubcontractorPerformance([strict, elsewhere], 'alpha', sdOnly)?.rejection).toEqual({
      rate: 0.1,
      target: 0.05,
      met: false,
    });
    expect(computeSubcontractorPerformance([strict, loose], 'alpha', sdOnly)?.rejection).toEqual({
      rate: 0.1,
      target: null,
      met: null,
    });
  });
});

describe('ranking by approval rate', () => {
  const rows = [
    ...batch('Alpha', 'A', 20, 18),
    ...batch('Beta', 'B', 10, 9),
    ...batch('Gamma', 'G', 10, 5),
    ...batch('Tiny', 'T', 2, 2),
    ...batch('', 'N', 12, 12),
  ];
  const rankOf = (key: string) => computeSubcontractorPerformance([project(rows)], key, sdOnly)?.ranking;

  it('leaves out firms with a small sample and rows without a subcontractor; equal rates share a place', () => {
    expect(MIN_RANKED_SUBMITTALS).toBe(10);
    expect(rankOf('alpha')).toEqual({ rank: 1, ranked: 3, sample: 20, minimum: 10 });
    expect(rankOf('beta')).toMatchObject({ rank: 1, sample: 10 });
    expect(rankOf('gamma')).toMatchObject({ rank: 3, sample: 10 });
    expect(rankOf('tiny')).toEqual({ rank: null, ranked: 3, sample: 2, minimum: 10 });
  });

  it('gives the same figures for the whole log, whatever the subcontractor filter of the caller', () => {
    const filtered = { today, filter: { ...sdOnly.filter, subcontractors: ['gamma'] } };
    const found = computeSubcontractorPerformance([project(rows)], 'gamma', filtered);
    expect(found?.ranking.ranked).toBe(3);
    expect(found?.wholeLog).toEqual({
      approvalRate: 46 / 54,
      firstTimeApprovalRate: 46 / 54,
      rejectionRate: 8 / 54,
      averageReviewRounds: 1,
    });
  });

  it('is null for a subcontractor without rows in the selection', () => {
    expect(computeSubcontractorPerformance([project(rows)], 'nobody', sdOnly)).toBeNull();
  });
});

describe('the logs of a subcontractor side by side (D40: never added together)', () => {
  const projects = [
    project([...batch('Alpha LLC', 'A', 3, 2), rev('ALPHA', 'M-1', 0, 'A', { logType: 'MS' })]),
    project([rev('ALPHA', 'M-1', 0, null, { logType: 'MS' }), rev('ALPHA', 'M-2', 0, 'A', { logType: 'MS' })]),
  ];
  const parts = (name: string) => (['MS', 'SD', 'AB'] as const).map((t) => subcontractorLogPart(projects, name, t, { today }));

  it('gives each log its own figures, in the order SD, MS, AB, with an empty log kept', () => {
    const found = combineSubcontractorLogs('alpha', parts('alpha'));
    expect(found?.logs.map((l) => [l.logType, l.projectCount, l.tiles.total])).toEqual([
      ['SD', 1, 3],
      ['MS', 2, 3],
      ['AB', 0, 0],
    ]);
    expect(found?.logs[2]?.performance).toBeNull();
    expect(found?.logs[0]?.performance?.ranking.sample).toBe(3);
    expect(found).toMatchObject({ key: 'alpha', name: 'Alpha LLC', aliases: ['Alpha LLC', 'ALPHA'] });
    expect(found).not.toHaveProperty('tiles');
  });

  it('is null for "(none)" and for a name no log has', () => {
    expect(combineSubcontractorLogs('', parts(''))).toBeNull();
    expect(combineSubcontractorLogs('nobody', parts('nobody'))).toBeNull();
  });
});
