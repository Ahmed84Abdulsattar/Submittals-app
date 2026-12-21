import { describe, expect, it } from 'vitest';
import type { Prisma } from '../generated/client';
import type { DbClient } from '../transaction-runner';
import {
  registerStampsOf,
  upsertRegisterRows,
  type RegisterRowRecord,
} from './register-index.queries';
import {
  registerIds,
  registerPage,
  UnknownRegisterSortError,
  type RegisterFilterParams,
  type RegisterSortField,
} from './register-read.queries';

/** A client that records the statements instead of sending them (the SQL is checked in the integration tests). */
function recorder(result: unknown[] = []) {
  const sent: Prisma.Sql[] = [];
  const record = (sql: Prisma.Sql) => {
    sent.push(sql);
    return Promise.resolve(result);
  };
  const db = { $queryRaw: record, $executeRaw: (sql: Prisma.Sql) => record(sql).then(() => 0) };
  return { db: db as unknown as DbClient, sent };
}

const P = '00000000-0000-4000-8000-000000000001';
const NONE: RegisterFilterParams = {
  projectIds: [P], logTypes: [], includeRemoved: false, includeRetired: false, revisionStates: ['L'], statuses: [],
  disciplineKeys: [], groupKeys: [], categoryKeys: [], subcontractorKeys: [], location1Keys: [], location2Keys: [],
  location3Keys: [], from: null, to: null, overdueFrom: null, overdueTo: null, lateVsPlan: false, rejectedTwice: false,
  lookAhead: null, q: null,
};
const oneLine = (sql: Prisma.Sql) => sql.text.replace(/\s+/g, ' ');
/** The n-th statement sent; fails the test when there is none. */
const nth = (sent: readonly Prisma.Sql[], n = 0): Prisma.Sql => sent[n] ?? expect.fail(`statement ${n} was not sent`);

describe('register read queries (ADR-0029 section 4)', () => {
  it('counts and pages the latest live rows in two subqueries of one statement (the partial index); one value is =', async () => {
    const { db, sent } = recorder([{ total: 3, ids: ['a'] }]);
    const live = { ...NONE, logTypes: ['SD' as const] };
    expect(await registerPage(db, live, { field: 'submittalRef', direction: 'asc' }, { skip: 0, take: 50 })).toEqual({ total: 3, ids: ['a'] });
    const text = oneLine(nth(sent, 0));
    const where = 'project_id = $1::uuid AND log_type = $2::text AND revision_state = $3::"RevisionState" AND NOT removed AND NOT retired';
    expect(text).toContain(`SELECT (SELECT count(*) FROM register_rows WHERE ${where})::int AS total`);
    // The output is not called id: an ORDER BY name binds to an output column first (it sorted by the text).
    expect(text).toContain('ARRAY(SELECT id::text AS page_id FROM register_rows WHERE project_id = $4::uuid AND log_type = $5::text');
    expect(text).toContain('ORDER BY submittal_ref_sort COLLATE "C" ASC NULLS LAST, rev ASC, id ASC OFFSET $7::int LIMIT $8::int');
    expect(text).not.toContain('WITH m');
    expect(nth(sent, 0).values).toEqual([P, 'SD', 'L', P, 'SD', 'L', 0, 50]);
  });

  it('reads the matched rows once for any other filter: id, Rev., Ref. key and the sort column only', async () => {
    const cases: [RegisterFilterParams, RegisterSortField, string][] = [
      [{ ...NONE, statuses: ['UR'] }, 'subcontractor', 'id, rev, submittal_ref_sort, subcontractor_sort'],
      [{ ...NONE, q: 'door' }, 'submittalRef', 'id, rev, submittal_ref_sort'],
      [{ ...NONE, revisionStates: ['L', 'S'] }, 'logType', 'id, rev, submittal_ref_sort, log_type'],
      [{ ...NONE, includeRemoved: true }, 'rev', 'id, rev, submittal_ref_sort'],
    ];
    for (const [filter, field, columns] of cases) {
      const { db, sent } = recorder([{ total: 0, ids: [] }]);
      await registerPage(db, filter, { field, direction: 'desc' }, { skip: 50, take: 50 });
      const text = oneLine(nth(sent, 0));
      expect(text).toContain(`WITH m AS (SELECT ${columns} FROM register_rows WHERE project_id = $1::uuid AND revision_state`);
      expect(text).toContain('SELECT (SELECT count(*) FROM m)::int AS total, ARRAY(SELECT id::text AS page_id FROM m ORDER BY');
    }
  });

  it('scopes one project with = and several with = ANY', async () => {
    const { db, sent } = recorder();
    const Q = '00000000-0000-4000-8000-000000000002';
    await registerIds(db, { ...NONE, projectIds: [P, Q] }, { field: 'rev', direction: 'asc' });
    expect(oneLine(nth(sent, 0))).toContain('WHERE project_id = ANY($1::uuid[]) AND revision_state = $2::"RevisionState"');
    expect(nth(sent, 0).values[0]).toEqual([P, Q]);
  });

  it('searches the joined values without a subquery; a needle holding the separator keeps the per-value form', async () => {
    const { db, sent } = recorder();
    await registerIds(db, { ...NONE, q: 'door' }, { field: 'rev', direction: 'asc' });
    await registerIds(db, { ...NONE, q: 'a\u0001b' }, { field: 'rev', direction: 'asc' });
    expect(oneLine(nth(sent, 0))).toContain('strpos(array_to_string(search_values, chr(1)), $3::text) > 0');
    expect(oneLine(nth(sent, 0))).not.toContain('unnest');
    expect(oneLine(nth(sent, 1))).toContain('EXISTS (SELECT 1 FROM unnest(search_values) AS s(value) WHERE strpos(s.value, $3::text) > 0)');
    expect(nth(sent, 1).values.at(-1)).toBe('a\u0001b');
  });

  it('maps every sort field to a fixed column; empty last both ways; tie-breaks always ascending', async () => {
    const fields: Record<RegisterSortField, string> = {
      submittalRef: 'submittal_ref_sort COLLATE "C"', rev: 'rev', logType: 'log_type COLLATE "C"',
      discipline: 'discipline_sort COLLATE "C"', category: 'category_sort COLLATE "C"', group: 'group_sort COLLATE "C"',
      subcontractor: 'subcontractor_sort COLLATE "C"', status: 'status_sort COLLATE "C"',
      plannedSubmissionDate: 'planned_submission_date', dateSubmitted: 'date_submitted', dateReturned: 'date_returned',
      dueDate: 'due_date', daysUnderReview: 'days_under_review', overdueDays: 'overdue_days',
      submissionDelayDays: 'submission_delay_days',
    };
    for (const [field, column] of Object.entries(fields) as [RegisterSortField, string][]) {
      const { db, sent } = recorder();
      await registerIds(db, NONE, { field, direction: 'desc' });
      const tieBreak = field === 'submittalRef' ? '' : ', submittal_ref_sort COLLATE "C" ASC NULLS LAST';
      expect(oneLine(nth(sent, 0))).toContain(`SELECT id::text AS "rowId" FROM register_rows`);
      expect(oneLine(nth(sent, 0))).toContain(`ORDER BY ${column} DESC NULLS LAST${tieBreak}, rev ASC, id ASC`);
    }
  });

  it('refuses a sort field outside the map before sending anything', async () => {
    const { db, sent } = recorder();
    const sort = { field: 'id; DROP TABLE users' as RegisterSortField, direction: 'asc' as const };
    await expect(registerIds(db, NONE, sort)).rejects.toBeInstanceOf(UnknownRegisterSortError);
    await expect(registerIds(db, NONE, { field: 'toString' as RegisterSortField, direction: 'asc' })).rejects.toBeInstanceOf(UnknownRegisterSortError);
    expect(sent).toEqual([]);
  });

  it('binds every filter value as a parameter: an empty list is no filter, text never enters the SQL', async () => {
    const { db, sent } = recorder();
    const hostile = "x'); DROP TABLE users; --";
    await registerIds(db, {
      ...NONE, logTypes: ['SD'], includeRemoved: true, includeRetired: true, statuses: ['A', 'B'], disciplineKeys: ['str'],
      groupKeys: ['g'], categoryKeys: ['c'], subcontractorKeys: ['acme'], location1Keys: ['p01'], location2Keys: ['l2'],
      location3Keys: ['z'], from: '2026-01-01', to: '2026-12-31', overdueFrom: 1, overdueTo: 30, lateVsPlan: true,
      rejectedTwice: true, lookAhead: '14', q: hostile,
    }, { field: 'rev', direction: 'asc' });
    const text = oneLine(nth(sent, 0));
    for (const condition of [
      'log_type = $2::text', 'revision_state = $3::"RevisionState"', 'status = ANY($4::text[])',
      'discipline_key = $5::text', 'group_key = $6::text', 'category_key = $7::text', 'subcontractor_keys && $8::text[]',
      'location1_key = $9::text', 'location3_key = $11::text', 'range_date >= $12::date',
      'range_date <= $13::date', 'overdue_age_days >= $14::int', 'overdue_age_days <= $15::int', 'late_vs_plan',
      'rejected_twice', '$16::text = ANY(look_ahead)', 'strpos(array_to_string(search_values, chr(1)), $17::text) > 0',
    ]) expect(text).toContain(condition);
    expect(text).not.toContain('NOT removed');
    expect(text).not.toContain('DROP TABLE');
    expect(nth(sent, 0).values.at(-1)).toBe(hostile);
  });

  it('an upper overdue bound alone is no filter; no revision state matches nothing; no visible project sends no statement', async () => {
    const { db, sent } = recorder();
    await registerIds(db, { ...NONE, overdueTo: 30 }, { field: 'rev', direction: 'asc' });
    expect(oneLine(nth(sent, 0))).not.toContain('overdue_age_days');
    await registerIds(db, { ...NONE, revisionStates: [] }, { field: 'rev', direction: 'asc' });
    expect(oneLine(nth(sent, 1))).toContain('revision_state = ANY($2::"RevisionState"[])');
    expect(nth(sent, 1).values[1]).toEqual([]);
    expect(await registerPage(db, { ...NONE, projectIds: [] }, { field: 'rev', direction: 'asc' }, { skip: 0, take: 50 }))
      .toEqual({ total: 0, ids: [] });
    expect(sent).toHaveLength(2);
  });
});

describe('register index writes (ADR-0029 section 2)', () => {
  const row = (n: number): RegisterRowRecord => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, projectId: P, logType: 'SD', removed: false,
    retired: false, revisionState: 'L', status: 'A', statusSort: 'a', submittalRefSort: `sd-${n}`, refKey: `SD-${n}`, rev: 0,
    disciplineSort: null, categorySort: null, groupSort: null, subcontractorSort: null, disciplineKey: '', categoryKey: '',
    groupKey: '', subcontractorKeys: [], location1Key: null, location2Key: null, location3Key: null, rangeDate: null,
    plannedSubmissionDate: null, dateSubmitted: '2026-10-01', dateReturned: null, dueDate: null, daysUnderReview: null,
    submissionDelayDays: null, overdueDays: 0, overdueAgeDays: null, lateVsPlan: false, rejectedTwice: false,
    lookAhead: ['14'], searchValues: [`sd-${n}`], contentHash: `h${n}`,
  });

  it('upserts 1,000 rows per statement as one jsonb parameter in snake_case; [] sends nothing', async () => {
    const { db, sent } = recorder();
    await upsertRegisterRows(db, []);
    expect(sent).toHaveLength(0);
    await upsertRegisterRows(db, Array.from({ length: 2_001 }, (_, n) => row(n)));
    expect(sent).toHaveLength(3);
    expect(sent.map((s) => s.values.length)).toEqual([1, 1, 1]);
    const first = JSON.parse(String(nth(sent, 0).values[0])) as Record<string, unknown>[];
    expect(first).toHaveLength(1_000);
    expect(first[0]).toMatchObject({ id: row(0).id, submittal_ref_sort: 'sd-0', date_submitted: '2026-10-01', look_ahead: ['14'] });
    expect(oneLine(nth(sent, 0))).toContain('WHERE register_rows.content_hash IS DISTINCT FROM EXCLUDED.content_hash');
  });

  it('reads the stamps of all logs with no project filter (the scan) and of no project with no statement', async () => {
    const { db, sent } = recorder();
    await registerStampsOf(db, null, null);
    expect(nth(sent, 0).values).toEqual([]);
    expect(await registerStampsOf(db, [], 'SD')).toEqual([]);
    expect(sent).toHaveLength(1);
  });
});
