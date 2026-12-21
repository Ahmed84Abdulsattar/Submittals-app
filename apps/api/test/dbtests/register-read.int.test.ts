import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  registerIds,
  registerPage,
  registerRefRowIds,
  upsertRegisterRows,
  type RegisterFilterParams,
  type RegisterRowRecord,
  type RegisterSortField,
} from '../../src/database';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { codePointCompare, indexRecord, noFilter, projectWithRows } from './register-fixtures';

/**
 * The register read SQL (ADR-0029 section 4) against a reference written here in TypeScript over the same index rows:
 * every sort field both ways (text keys in code point order, COLLATE "C", whatever the database's collation; empty last;
 * ties by Ref., Rev., id), paging with its total, every filter, and the rows of whole Refs. Integration only.
 */
const TEXT = ['b', 'B', '_', 'é', 'a', null, 'Z', '\uFF21', '\u{1F600}', '', 'a 1', 'a', '10', '9'] as const;
/** A fixed spread of the values over the rows: each (row, column) pair takes a different-looking pick. */
const mix = (n: number, salt: number): number => (Math.imul(n + 1, 2654435761) ^ Math.imul(salt + 1, 40503)) >>> 0;
const pick = <T>(list: readonly T[], n: number, salt: number): T => list[mix(n, salt) % list.length] as T;
const date = (n: number, salt: number): string | null => pick([null, '2026-09-30', '2026-10-01', '2026-10-15', '2027-01-02'], n, salt);
const int = (n: number, salt: number): number | null => pick([null, 0, 1, 3, 12, -2], n, salt);

function recordOf(id: string, projectId: string, n: number): RegisterRowRecord {
  return indexRecord(id, projectId, {
    logType: pick(['SD', 'MS', 'AB'] as const, n, 1), removed: n % 9 === 4, retired: n % 11 === 6,
    revisionState: pick(['L', 'L', 'S', 'X'] as const, n, 2), status: pick([null, 'A', 'C', 'UR'], n, 3),
    statusSort: pick(TEXT, n, 3), submittalRefSort: pick(['ref-1', 'Ref-1', 'ref-2', 'same', null], n, 4),
    refKey: pick(['K1', 'K2', 'K3'], n, 4), rev: pick([0, 0, 1, 2], n, 5), disciplineSort: pick(TEXT, n, 6),
    categorySort: pick(TEXT, n, 7), groupSort: pick(TEXT, n, 8), subcontractorSort: pick(TEXT, n, 9),
    disciplineKey: pick(['str', 'arch'], n, 6), categoryKey: pick(['c1', 'c2', ''], n, 7), groupKey: pick(['g', ''], n, 8),
    subcontractorKeys: pick([[], ['acme'], ['acme', 'beta'], ['beta']], n, 9), location1Key: pick([null, 'p01', 'p02'], n, 10),
    location2Key: pick([null, 'l2'], n, 11), location3Key: pick([null, 'z'], n, 12), rangeDate: date(n, 13),
    plannedSubmissionDate: date(n, 14), dateSubmitted: date(n, 15), dateReturned: date(n, 16), dueDate: date(n, 17),
    daysUnderReview: int(n, 18), submissionDelayDays: int(n, 19), overdueDays: int(n, 20) ?? 0,
    overdueAgeDays: pick([null, 1, 2, 5, 40], n, 21), lateVsPlan: n % 3 === 0, rejectedTwice: n % 5 === 0,
    lookAhead: pick([[], ['14'], ['14', '28']], n, 22), searchValues: pick([['ab-1', 'title'], ['xab'], [], ['شركة']], n, 23),
  });
}

const VALUE: Readonly<Record<RegisterSortField, (r: RegisterRowRecord) => string | number | null>> = {
  submittalRef: (r) => r.submittalRefSort, rev: (r) => r.rev, logType: (r) => r.logType, discipline: (r) => r.disciplineSort,
  category: (r) => r.categorySort, group: (r) => r.groupSort, subcontractor: (r) => r.subcontractorSort,
  status: (r) => r.statusSort, plannedSubmissionDate: (r) => r.plannedSubmissionDate, dateSubmitted: (r) => r.dateSubmitted,
  dateReturned: (r) => r.dateReturned, dueDate: (r) => r.dueDate, daysUnderReview: (r) => r.daysUnderReview,
  overdueDays: (r) => r.overdueDays, submissionDelayDays: (r) => r.submissionDelayDays,
};

/** The order the domain's sortViews gives under ADR-0029 R1 (option B): code point order of the keys. */
function referenceOrder(rows: readonly RegisterRowRecord[], field: RegisterSortField, direction: 'asc' | 'desc'): string[] {
  const compare = (a: string | number | null, b: string | number | null): number => {
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
    const result = typeof a === 'number' && typeof b === 'number' ? a - b : codePointCompare(String(a), String(b));
    return direction === 'desc' ? -result : result;
  };
  const refOrder = (a: string | null, b: string | null): number =>
    a === null || b === null ? (a === b ? 0 : a === null ? 1 : -1) : codePointCompare(a, b);
  return [...rows].sort((x, y) => compare(VALUE[field](x), VALUE[field](y)) ||
    refOrder(x.submittalRefSort, y.submittalRefSort) || x.rev - y.rev || codePointCompare(x.id, y.id)).map((r) => r.id);
}

/** The SQL conditions of register-read.queries.ts, written again in TypeScript. */
function referenceMatch(f: RegisterFilterParams, r: RegisterRowRecord): boolean {
  const inList = (list: readonly string[], value: string | null) => list.length === 0 || (value !== null && list.includes(value));
  const age = r.overdueAgeDays;
  return f.projectIds.includes(r.projectId) && inList(f.logTypes, r.logType) && f.revisionStates.includes(r.revisionState as 'L') &&
    (f.includeRemoved || !r.removed) && (f.includeRetired || !r.retired) && inList(f.statuses, r.status) &&
    inList(f.disciplineKeys, r.disciplineKey) && inList(f.groupKeys, r.groupKey) && inList(f.categoryKeys, r.categoryKey) &&
    (f.subcontractorKeys.length === 0 || r.subcontractorKeys.some((k) => f.subcontractorKeys.includes(k))) &&
    inList(f.location1Keys, r.location1Key) && inList(f.location2Keys, r.location2Key) && inList(f.location3Keys, r.location3Key) &&
    (f.from === null || (r.rangeDate !== null && r.rangeDate >= f.from)) && (f.to === null || (r.rangeDate !== null && r.rangeDate <= f.to)) &&
    (f.overdueFrom === null || (age !== null && age >= f.overdueFrom && (f.overdueTo === null || age <= f.overdueTo))) &&
    (!f.lateVsPlan || r.lateVsPlan) && (!f.rejectedTwice || r.rejectedTwice) &&
    (f.lookAhead === null || r.lookAhead.includes(f.lookAhead)) && (f.q === null || r.searchValues.some((v) => v.includes(f.q ?? '')));
}

describe('register read queries', () => {
  let db: TestDatabase;
  let records: RegisterRowRecord[];
  let all: RegisterFilterParams;

  beforeAll(async () => {
    db = await startTestDatabase();
    const p1 = await projectWithRows(db.prisma, 40);
    const p2 = await projectWithRows(db.prisma, 8);
    records = [...p1.rowIds.map((id, n) => recordOf(id, p1.projectId, n)), ...p2.rowIds.map((id, n) => recordOf(id, p2.projectId, n + 40))];
    await upsertRegisterRows(db.prisma, records);
    all = { ...noFilter([p1.projectId, p2.projectId]), revisionStates: ['L', 'S', 'X'], includeRemoved: true, includeRetired: true };
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  it('orders every sort field both ways as the domain does: keys in code point order, empty last, ties by Ref., Rev., id', async () => {
    const live = noFilter(all.projectIds);
    const liveRecords = records.filter((r) => referenceMatch(live, r));
    // All three log types went through the upsert (an enum-typed record value stored into the TEXT column): the
    // logType sort below compares what was stored.
    expect(new Set(records.map((r) => r.logType))).toEqual(new Set(['SD', 'MS', 'AB']));
    for (const field of Object.keys(VALUE) as RegisterSortField[]) {
      for (const direction of ['asc', 'desc'] as const) {
        const sort = { field, direction };
        expect(await registerIds(db.prisma, all, sort), `${field} ${direction}`).toEqual(referenceOrder(records, field, direction));
        // Both shapes of registerPage: the matched rows read once (any other filter) and the two subqueries (latest live).
        expect((await registerPage(db.prisma, all, sort, { skip: 0, take: 1_000 })).ids, `page ${field} ${direction}`)
          .toEqual(referenceOrder(records, field, direction));
        expect(await registerPage(db.prisma, live, sort, { skip: 0, take: 1_000 }), `live ${field} ${direction}`)
          .toEqual({ total: liveRecords.length, ids: referenceOrder(liveRecords, field, direction) });
      }
    }
  });

  it('pages in that order with the total of one snapshot; a page past the end keeps its total', async () => {
    const sort = { field: 'discipline', direction: 'desc' } as const;
    const ids = await registerIds(db.prisma, all, sort);
    const pages: string[] = [];
    for (let skip = 0; skip < ids.length; skip += 7) {
      const page = await registerPage(db.prisma, all, sort, { skip, take: 7 });
      expect(page.total).toBe(records.length);
      pages.push(...page.ids);
    }
    expect(pages).toEqual(ids);
    expect(await registerPage(db.prisma, all, sort, { skip: 500, take: 50 })).toEqual({ total: records.length, ids: [] });
  });

  it('pages the latest live rows of one log type in the default order (the partial index) with their total', async () => {
    const live = { ...noFilter(all.projectIds), logTypes: ['SD' as const] };
    const sort = { field: 'submittalRef', direction: 'asc' } as const;
    const ids = referenceOrder(records.filter((r) => referenceMatch(live, r)), 'submittalRef', 'asc');
    expect(ids.length).toBeGreaterThan(5);
    const pages: string[] = [];
    for (let skip = 0; skip < ids.length; skip += 3) {
      const page = await registerPage(db.prisma, live, sort, { skip, take: 3 });
      expect(page.total).toBe(ids.length);
      pages.push(...page.ids);
    }
    expect(pages).toEqual(ids);
    expect(await registerPage(db.prisma, live, sort, { skip: 500, take: 50 })).toEqual({ total: ids.length, ids: [] });
  });

  it('filters as the reference does, alone and together; by default only live latest rows', async () => {
    const live = noFilter(all.projectIds);
    const cases: RegisterFilterParams[] = [
      live, all, { ...all, projectIds: all.projectIds.slice(1) }, { ...all, logTypes: ['MS', 'AB'] },
      { ...all, revisionStates: ['S', 'X'] }, { ...live, includeRemoved: true }, { ...live, includeRetired: true },
      { ...all, statuses: ['A', 'UR'] }, { ...all, disciplineKeys: ['arch'] }, { ...all, groupKeys: [''] },
      { ...all, categoryKeys: ['c1', ''] }, { ...all, subcontractorKeys: ['acme'] }, { ...all, subcontractorKeys: ['beta', 'zzz'] },
      { ...all, location1Keys: ['p01'] }, { ...all, location2Keys: ['l2'] }, { ...all, location3Keys: ['z'] },
      { ...all, from: '2026-10-01' }, { ...all, to: '2026-10-15' }, { ...all, from: '2026-10-01', to: '2026-10-01' },
      { ...all, overdueFrom: 1, overdueTo: null }, { ...all, overdueFrom: 2, overdueTo: 5 }, { ...all, overdueTo: 5 },
      { ...all, lateVsPlan: true }, { ...all, rejectedTwice: true }, { ...all, lookAhead: '28' }, { ...all, q: 'ab' },
      { ...all, q: 'شر' }, { ...all, q: "'; drop table users; --" }, { ...all, q: '1t' }, { ...all, q: '1\u0001t' },
      { ...all, q: '' }, { ...live, logTypes: ['SD'] }, { ...live, logTypes: ['MS', 'AB'] }, { ...all, statuses: ['A'] },
      { ...all, revisionStates: [] },
      { ...live, statuses: ['C'], subcontractorKeys: ['acme'], lateVsPlan: true, q: 'ab' },
    ];
    for (const [n, filter] of cases.entries()) {
      const expected = records.filter((r) => referenceMatch(filter, r));
      const got = await registerPage(db.prisma, filter, { field: 'submittalRef', direction: 'asc' }, { skip: 0, take: 1_000 });
      expect(got, `case ${n}`).toEqual({ total: expected.length, ids: referenceOrder(expected, 'submittalRef', 'asc') });
    }
    expect(await registerIds(db.prisma, { ...all, projectIds: [] }, { field: 'rev', direction: 'asc' })).toEqual([]);
  });

  it('returns every row of the whole Refs of the given rows, in every state, and only of their project and log type', async () => {
    const asked = records.filter((r) => r.removed || r.retired).slice(0, 2);
    const same = (r: RegisterRowRecord) =>
      asked.some((a) => a.projectId === r.projectId && a.logType === r.logType && a.refKey === r.refKey);
    const got = await registerRefRowIds(db.prisma, asked.map((r) => r.id));
    expect([...got].sort()).toEqual(records.filter(same).map((r) => r.id).sort());
    expect(got.length).toBeGreaterThan(asked.length);
    expect(await registerRefRowIds(db.prisma, [])).toEqual([]);
  });
});
