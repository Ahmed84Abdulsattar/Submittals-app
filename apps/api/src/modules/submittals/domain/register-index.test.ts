import { createHash } from 'node:crypto';
import { sortKeyOf } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { caseViews } from './register-cases.fixture';
import { REGISTER_INDEX_REVISION, registerIndexOf } from './register-index';

/**
 * Golden fingerprints of `registerIndexOf` over the cases, per REGISTER_INDEX_REVISION. A stored index built by another
 * revision is rebuilt (ADR-0029 section 2), so a change of any value MUST bump the revision; add its fingerprint here.
 * A change of the cases themselves (register-cases.fixture.ts) changes the fingerprint too: then replace it, same revision.
 */
const GOLDEN: Readonly<Record<number, string>> = {
  1: '5338430a467f183b7ac31498c754124801fa6c4a754b6ac33e851d1dd878b721',
};

const fingerprint = (): string =>
  createHash('sha256').update(JSON.stringify(caseViews().map(registerIndexOf))).digest('hex');

describe('registerIndexOf (ADR-0029 section 1)', () => {
  it('gives the golden rows of this revision', () => {
    expect(fingerprint(), 'registerIndexOf changed: bump REGISTER_INDEX_REVISION and add its fingerprint').toBe(
      GOLDEN[REGISTER_INDEX_REVISION],
    );
  });

  it('keeps what the filters and the sort need of a row with the consultant', () => {
    const view = caseViews().find((v) => v.effective.row.submittalRef === 'A-1' && v.effective.row.rev === 1);
    expect(view && registerIndexOf(view)).toEqual({
      id: '00000000-0000-4000-8000-000000000002',
      projectId: 'project-1',
      logType: 'SD',
      removed: false,
      retired: false,
      revisionState: 'L',
      status: 'UR',
      statusSort: sortKeyOf('UR'),
      submittalRefSort: sortKeyOf('A-1'),
      refKey: 'A-1',
      rev: 1,
      disciplineSort: sortKeyOf('OT'),
      categorySort: sortKeyOf('?'),
      groupSort: null,
      subcontractorSort: sortKeyOf('M/s Alpha L.L.C.'),
      disciplineKey: 'ot',
      categoryKey: '?',
      groupKey: '?',
      subcontractorKeys: ['alpha'],
      location1Key: 'zone 1',
      location2Key: '(not set)',
      location3Key: '(not set)',
      rangeDate: '2026-10-01',
      plannedSubmissionDate: null,
      dateSubmitted: '2026-10-01',
      dateReturned: null,
      dueDate: '2026-10-15',
      daysUnderReview: 18,
      submissionDelayDays: null,
      overdueDays: 0,
      overdueAgeDays: null,
      lateVsPlan: false,
      rejectedTwice: false,
      lookAhead: ['RETURN_14', 'RETURN_28'],
      searchValues: ['a-1'],
    });
  });

  it('has no location keys on a material row, the group to sort by, and an overdue age only while overdue', () => {
    const rows = caseViews().map(registerIndexOf);
    const byRef = (ref: string) => rows.filter((r) => r.submittalRefSort === sortKeyOf(ref));
    expect(byRef('M-1')[0]).toMatchObject({ location1Key: null, location2Key: null, location3Key: null, groupSort: sortKeyOf('1. Structure') });
    expect(byRef('M-1')[0]?.searchValues).toEqual(['m-1', 'ready mix concrete', 'c40 mix']);
    expect(byRef('A-3')[0]).toMatchObject({ overdueDays: 4, overdueAgeDays: 4 });
    expect(byRef('A-10').map((r) => [r.revisionState, r.overdueDays, r.overdueAgeDays])).toEqual([
      ['X', 0, null],
      ['S', 3, null],
    ]);
    expect(byRef('A 9').at(-1)).toMatchObject({ refKey: 'A 9', rejectedTwice: true });
    expect(byRef('a-2')[0]).toMatchObject({ lateVsPlan: true, submissionDelayDays: 29, rangeDate: '2026-09-20' });
  });
});
