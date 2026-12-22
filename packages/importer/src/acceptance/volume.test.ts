import { describe, expect, it } from 'vitest';
import { MS_SAMPLE_REPORT_DATE, msSampleRows } from '../fixtures/ms-sample';
import { UNIFIED_MS_V1 } from '../unified/profiles';
import { importUnified } from '../unified/import-unified';
import { buildUnifiedWorkbook, type FixtureRow } from '../unified/write-workbook';
import { analyse, fixtureJson } from './support';

/**
 * A log of more than 1,500 rows (the size of a large project's log): the Material sample 32 times, each copy with its
 * own Submittal Ref. Nos., so every copy keeps the sample's revisions. Every row must be read, the L / S / X rule must
 * hold at that size, and the import must stay within seconds.
 */
const COPIES = 32;

interface MsExpected {
  readonly rows: number;
  readonly revisionStates: Readonly<Record<string, number>>;
  readonly latestStatusCounts: Readonly<Record<string, number>>;
}

const expected = fixtureJson<MsExpected>('ms-sample-expected.json');

function copyOf(rows: readonly FixtureRow[], copy: number): FixtureRow[] {
  return rows.map((row) => ({ ...row, fields: { ...row.fields, submittalRef: `${String(row.fields.submittalRef)}-C${copy}` } }));
}

const rows = Array.from({ length: COPIES }, (_, copy) => copyOf(msSampleRows(), copy)).flat();
const bytes = buildUnifiedWorkbook({
  profile: UNIFIED_MS_V1,
  header: { name: 'Volume', code: 'i990', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 },
  rows,
});
const times = (counts: Readonly<Record<string, number>>): Record<string, number> =>
  Object.fromEntries(Object.entries(counts).map(([key, n]) => [key, n * COPIES]));

describe(`a unified log of ${expected.rows * COPIES} rows`, () => {
  const started = performance.now();
  const result = importUnified(bytes, { reportDate: MS_SAMPLE_REPORT_DATE });
  const ms = performance.now() - started;

  it('is read completely, without warnings', () => {
    expect(rows.length).toBeGreaterThan(1_500);
    expect(result.rejection).toBeNull();
    expect(result.summary).toMatchObject({ rowsRead: rows.length, rowsImported: rows.length, rowsSkipped: 0 });
    expect(result.warnings).toEqual([]);
  });

  it('keeps the L / S / X states and the latest statuses of every copy', () => {
    const { kpis } = analyse(result, MS_SAMPLE_REPORT_DATE);
    expect(kpis.revisionStates).toEqual(times(expected.revisionStates));
    expect(kpis.statusCounts).toEqual(times(expected.latestStatusCounts));
  });

  it('takes seconds, not minutes', () => {
    // Generous for a busy CI runner; the import of this file takes well under a second on a laptop.
    expect(ms).toBeLessThan(15_000);
  });
});
