import { compareSortKeys } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { caseViews } from './register-cases.fixture';
import { registerPredicate, type RegisterCriteria } from './register';
import { registerIndexOf, type RegisterIndexRow } from './register-index';
import { REGISTER_SORT_FIELDS, registerQueryOf, type RegisterQuery } from './register-query';
import { sortViews, type SortField, type SortSpec } from './sort';

/**
 * What the SQL of ADR-0029 section 4 does, written out over index rows: compare only. If this matches the in-memory
 * register for every case, the index holds what the filters need and `registerQueryOf` builds the right parameters;
 * the integration equivalence suite then proves the SQL itself.
 */
const anyOf = (list: readonly string[], value: string | null): boolean =>
  list.length === 0 || (value !== null && list.includes(value));

function dimensionsMatch(r: RegisterIndexRow, q: RegisterQuery): boolean {
  return (
    anyOf(q.statuses, r.status) &&
    anyOf(q.disciplineKeys, r.disciplineKey) &&
    anyOf(q.groupKeys, r.groupKey) &&
    anyOf(q.categoryKeys, r.categoryKey) &&
    (q.subcontractorKeys.length === 0 || r.subcontractorKeys.some((k) => q.subcontractorKeys.includes(k))) &&
    anyOf(q.location1Keys, r.location1Key) &&
    anyOf(q.location2Keys, r.location2Key) &&
    anyOf(q.location3Keys, r.location3Key)
  );
}

function flagsMatch(r: RegisterIndexRow, q: RegisterQuery): boolean {
  const age = r.overdueAgeDays;
  return (
    (q.from === null || (r.rangeDate !== null && r.rangeDate >= q.from)) &&
    (q.to === null || (r.rangeDate !== null && r.rangeDate <= q.to)) &&
    (q.overdueFrom === null || (age !== null && age >= q.overdueFrom && (q.overdueTo === null || age <= q.overdueTo))) &&
    (!q.lateVsPlan || r.lateVsPlan) &&
    (!q.rejectedTwice || r.rejectedTwice) &&
    (q.lookAhead === null || r.lookAhead.includes(q.lookAhead)) &&
    (q.q === null || r.searchValues.some((v) => v.includes(q.q ?? '')))
  );
}

const sqlWhere = (r: RegisterIndexRow, q: RegisterQuery): boolean =>
  (q.logTypes.length === 0 || q.logTypes.includes(r.logType)) &&
  (!r.removed || q.includeRemoved) &&
  (!r.retired || q.includeRetired) &&
  q.revisionStates.includes(r.revisionState) &&
  dimensionsMatch(r, q) &&
  flagsMatch(r, q);

const COLUMN: Record<SortField, (r: RegisterIndexRow) => string | number | null> = {
  submittalRef: (r) => r.submittalRefSort, rev: (r) => r.rev, logType: (r) => r.logType, discipline: (r) => r.disciplineSort,
  category: (r) => r.categorySort, group: (r) => r.groupSort, subcontractor: (r) => r.subcontractorSort, status: (r) => r.statusSort,
  plannedSubmissionDate: (r) => r.plannedSubmissionDate, dateSubmitted: (r) => r.dateSubmitted,
  dateReturned: (r) => r.dateReturned, dueDate: (r) => r.dueDate, daysUnderReview: (r) => r.daysUnderReview,
  overdueDays: (r) => r.overdueDays, submissionDelayDays: (r) => r.submissionDelayDays,
};

/** NULLS LAST in both directions; text by code point (`COLLATE "C"`), numbers as numbers. */
function compareColumn(x: string | number | null, y: string | number | null, direction: 'asc' | 'desc'): number {
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  const result = typeof x === 'number' && typeof y === 'number' ? x - y : compareSortKeys(String(x), String(y));
  return direction === 'asc' ? result : -result;
}

/** ORDER BY <column> <dir> NULLS LAST, submittal_ref_sort NULLS LAST, rev, id (all compared as stored). */
function sqlOrder(sort: SortSpec): (a: RegisterIndexRow, b: RegisterIndexRow) => number {
  return (a, b) =>
    compareColumn(COLUMN[sort.field](a), COLUMN[sort.field](b), sort.direction) ||
    compareColumn(a.submittalRefSort, b.submittalRefSort, 'asc') ||
    a.rev - b.rev ||
    compareSortKeys(a.id, b.id);
}

const VIEWS = caseViews();
const INDEX = VIEWS.map(registerIndexOf);

function bothWays(criteria: RegisterCriteria, sort?: SortSpec): { memory: string[]; index: string[] } {
  const memory = sortViews(VIEWS.filter(registerPredicate(criteria)), sort).map((v) => v.stored.id);
  const query = registerQueryOf(criteria, sort);
  const index = INDEX.filter((r) => sqlWhere(r, query)).sort(sqlOrder(query.sort)).map((r) => r.id);
  return { memory, index };
}

const SD: RegisterCriteria = { logTypes: ['SD'] };
const SINGLE: readonly RegisterCriteria[] = [
  {}, SD, { logTypes: ['MS'] }, { revisionStates: ['S'] }, { revisionStates: ['L', 'S', 'X'] }, { revisionStates: ['X'] },
  { statuses: ['UR'] }, { statuses: ['NS', 'B'] }, { disciplines: ['stu'] }, { disciplines: [' ot '] },
  { groups: ['1.  structure'] }, { categories: ['UNKNOWN THINGS'] }, { categories: ['?'] },
  { subcontractors: ['alpha'] }, { subcontractors: ['Gulf Steel'] }, { subcontractors: ['gulf stl'] }, { subcontractors: ['(none)'] },
  { location1: ['zone 1'] }, { location2: ['(not set)'] }, { location3: ['level 2'] }, { logTypes: ['MS'], location2: ['(not set)'] },
  { from: '2026-09-15' }, { to: '2026-09-15' }, { from: '2026-09-20', to: '2026-10-10' },
  { overdue: true }, { overdueMin: 8 }, { overdueMax: 7 }, { overdueMin: 8, overdueMax: 14 }, { overdue: false },
  { lateVsPlan: true }, { rejectedTwice: true },
  { lookAhead: 'SUBMIT_14' }, { lookAhead: 'SUBMIT_28' }, { lookAhead: 'RETURN_14' }, { lookAhead: 'RETURN_28' },
  { q: '  FAÇADE ' }, { q: 'a-1' }, { q: 'c40' }, { q: 'dwg' }, { q: '   ' }, { q: 'stair 3' },
  { includeRetired: true }, { includeRemoved: true }, { includeRetired: true, includeRemoved: true },
];

describe('registerQueryOf over the register index (ADR-0029 section 4)', () => {
  it.each(SINGLE.map((c) => [JSON.stringify(c), c] as const))('filters %s like registerPredicate', (_name, criteria) => {
    const { memory, index } = bothWays(criteria);
    expect(index).toEqual(memory);
  });

  it('filters every pair of filters like registerPredicate', () => {
    for (const a of SINGLE) {
      for (const b of SINGLE) {
        const { memory, index } = bothWays({ ...a, ...b, revisionStates: ['L', 'S', 'X'] });
        expect(index, JSON.stringify({ a, b })).toEqual(memory);
      }
    }
  });

  it('sorts by every field in both directions like sortViews, ties on Ref., Rev., id', () => {
    for (const field of REGISTER_SORT_FIELDS) {
      for (const direction of ['asc', 'desc'] as const) {
        const all: RegisterCriteria = { revisionStates: ['L', 'S', 'X'], includeRetired: true, includeRemoved: true };
        const { memory, index } = bothWays(all, { field, direction });
        expect(index, `${field} ${direction}`).toEqual(memory);
      }
    }
  });

  it('defaults to the latest rows in Ref. order and leaves blank text out', () => {
    const query = registerQueryOf({ q: '  ', statuses: [] }, undefined);
    expect(query).toMatchObject({ revisionStates: ['L'], statuses: [], q: null, sort: { field: 'submittalRef', direction: 'asc' } });
    expect(registerQueryOf({ overdueMax: 7, subcontractors: ['M/s Gulf Steel L.L.C.'] }, undefined)).toMatchObject({
      overdueFrom: 1,
      overdueTo: 7,
      subcontractorKeys: ['gulfsteel'],
    });
  });
});
