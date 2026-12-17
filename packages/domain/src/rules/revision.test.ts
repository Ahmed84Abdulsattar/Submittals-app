import { describe, expect, it } from 'vitest';
import { row } from '../__tests__/builders';
import { countLatest, refKeyOf, revisionStatesOf, statusOf } from './revision';

describe('statusOf', () => {
  it('uses the consultant code when entered', () => {
    expect(statusOf(row({ consultantCode: 'C', dateSubmitted: '2026-01-01' }))).toBe('C');
  });

  it('is UR when submitted without a code, NS when only planned, null otherwise', () => {
    expect(
      statusOf(row({ dateSubmitted: '2026-01-01', plannedSubmissionDate: '2026-01-01' })),
    ).toBe('UR');
    expect(statusOf(row({ plannedSubmissionDate: '2026-01-01' }))).toBe('NS');
    expect(statusOf(row())).toBeNull();
  });
});

describe('refKeyOf', () => {
  it('compares refs trimmed, spaces collapsed and case-insensitively', () => {
    expect(refKeyOf('  syn1-sd  arc-1 ')).toBe('SYN1-SD ARC-1');
  });
});

describe('revisionStatesOf', () => {
  it('marks lower revisions of the same ref S and the highest L', () => {
    const rows = [
      row({ rev: 0 }),
      row({ rev: 2 }),
      row({ rev: 1 }),
      row({ submittalRef: 'OTHER', rev: 0 }),
    ];
    expect(revisionStatesOf(rows)).toEqual(['S', 'L', 'S', 'L']);
  });

  it('marks TR rows X, and a TR at a higher rev still supersedes lower revs', () => {
    const rows = [row({ rev: 0, consultantCode: 'C' }), row({ rev: 1, consultantCode: 'TR' })];
    expect(revisionStatesOf(rows)).toEqual(['S', 'X']);
  });

  it('keeps duplicates of the highest rev both L', () => {
    expect(revisionStatesOf([row({ rev: 0 }), row({ rev: 0 })])).toEqual(['L', 'L']);
  });

  it('matches refs case-insensitively and per log type', () => {
    const rows = [
      row({ submittalRef: 'x-1', rev: 0 }),
      row({ submittalRef: 'X-1 ', rev: 1 }),
      row({ submittalRef: 'X-1', rev: 0, logType: 'MS' }),
    ];
    expect(revisionStatesOf(rows)).toEqual(['S', 'L', 'L']);
  });

  it('compares retired legacy history only among itself', () => {
    const rows = [row({ rev: 0 }), row({ rev: 3, source: 'LEGACY', retired: true })];
    expect(revisionStatesOf(rows)).toEqual(['L', 'L']);
  });
});

describe('countLatest', () => {
  it('counts each Ref. No. once, by its latest revision, and leaves terminated ones out', () => {
    const rows = [
      row({ submittalRef: 'A-1', rev: 0 }),
      row({ submittalRef: 'A-1', rev: 1 }),
      row({ submittalRef: 'A-2', rev: 0 }),
      row({ submittalRef: 'A-3', rev: 0, consultantCode: 'TR' }),
    ];
    expect(countLatest(rows)).toBe(2);
    expect(countLatest([])).toBe(0);
  });
});
