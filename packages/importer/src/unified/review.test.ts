import { describe, expect, it } from 'vitest';
import { importUnified } from './import-unified';
import { promoteAccepted, reviewKeyOfRow, type ReviewDecision } from './review';
import { buildSdSyntheticWorkbook, SD_SYNTHETIC_REPORT_DATE as TODAY } from '../fixtures/sd-synthetic';

const result = importUnified(buildSdSyntheticWorkbook(), { reportDate: TODAY });

describe('rows held for review (D33)', () => {
  it('a row with a Ref but a missing value is held, not skipped; the hash ignores the row position', () => {
    expect(result.review.map((r) => r.row)).toEqual([40, 41, 42]);
    expect(result.skipped).toEqual([]);
    const row = result.review[0];
    if (!row) throw new Error('no review row');
    expect(row.rev).not.toBeNull();
    expect(result.review[2]?.rev).toBeNull();
    expect(row.hash).toMatch(/^[0-9a-f]+$/);
  });

  it('accepting a row makes it a record with the missing fields; pending and rejected rows stay out', () => {
    const [first, second, third] = result.review;
    if (!first || !second || !third) throw new Error('need 3 review rows');
    const decisions = new Map<string, ReviewDecision>([[reviewKeyOfRow(first), 'ACCEPTED'], [reviewKeyOfRow(second), 'REJECTED']]);
    const records = promoteAccepted(result.records, result.review, decisions);
    expect(records).toHaveLength(result.records.length + 1);
    const added = records.find((r) => r.data.sourceRow === first.row);
    expect(added?.missingFields).toEqual(['Category']);
    expect(added?.data.category).toBeNull();
    expect(new Set(records.map((r) => r.rowKey)).size).toBe(records.length);
    expect(promoteAccepted(result.records, result.review, new Map())).toHaveLength(result.records.length);
  });
});
