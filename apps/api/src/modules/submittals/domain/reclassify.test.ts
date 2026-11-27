import { describe, expect, it } from 'vitest';
import { logsToReclassify, reclassificationsOf, reclassifiedWarnings } from './reclassify';
import { viewRows } from './row-views';
import type { StoredRow } from './row-model';
import { storedRow, testSettings, TODAY } from './rows.fixture';

const SETTINGS = testSettings();

const stored = (row: StoredRow, discipline: string | null, warnings: string[] = []): StoredRow => ({
  ...row,
  warnings,
  readModel: { ...row.readModel, discipline },
});

describe('reclassifiedWarnings', () => {
  it('replaces only the classification warnings and keeps the others in order', () => {
    expect(reclassifiedWarnings(['INVALID_DATE', 'UNKNOWN_DISCIPLINE', 'FUTURE_DATE'], ['UNKNOWN_CATEGORY'])).toEqual([
      'INVALID_DATE',
      'FUTURE_DATE',
      'UNKNOWN_CATEGORY',
    ]);
    expect(reclassifiedWarnings(['UNKNOWN_CATEGORY'], ['UNKNOWN_CATEGORY', 'OVERDUE_MISSING'])).toEqual(['UNKNOWN_CATEGORY']);
  });
});

describe('reclassificationsOf (D48 backfill)', () => {
  it('maps an old variant to its canonical discipline and an unknown category to Others, inputs untouched', () => {
    const variant = stored(storedRow({ category: '1.04 Concrete Works' }), 'STR');
    const unknown = stored(storedRow({ category: 'No such category' }), '?', ['UNKNOWN_CATEGORY']);
    const changes = reclassificationsOf(viewRows([variant, unknown], [], SETTINGS, TODAY));
    expect(changes).toEqual([
      { id: variant.id, discipline: 'STU', warnings: [] },
      { id: unknown.id, discipline: 'OT', warnings: ['UNKNOWN_CATEGORY'] },
    ]);
  });

  it('is idempotent: a row already canonical with the same warnings is not written', () => {
    const done = stored(storedRow({ category: '2.01 Joinery' }), 'ARC', ['INVALID_DATE']);
    expect(reclassificationsOf(viewRows([done], [], SETTINGS, TODAY))).toEqual([]);
  });
});

describe('logsToReclassify', () => {
  const codes = new Set(['GEN', 'STU', 'OT']);
  it('lists each project + log type that stores a non-canonical or missing discipline once', () => {
    const logs = logsToReclassify(
      [
        { projectId: 'p1', logType: 'SD', discipline: 'STU' },
        { projectId: 'p1', logType: 'SD', discipline: 'STR' },
        { projectId: 'p1', logType: 'SD', discipline: '?' },
        { projectId: 'p1', logType: 'MS', discipline: null },
        { projectId: 'p2', logType: 'SD', discipline: 'GEN' },
        { projectId: 'p3', logType: 'AB', discipline: 'STR' },
      ],
      (id) => (id === 'p3' ? undefined : codes),
    );
    expect(logs).toEqual([
      { projectId: 'p1', logType: 'SD' },
      { projectId: 'p1', logType: 'MS' },
    ]);
  });
});
