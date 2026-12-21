import type { SubmittalRowData } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { buildSdSyntheticWorkbook } from '../fixtures/sd-synthetic';
import { importUnified } from '../unified/import-unified';
import { payloadHashOf } from '../unified/review';
import { rowContentKey } from './diff-rows';

const first = importUnified(buildSdSyntheticWorkbook(), { reportDate: '2026-10-19' }).records[0];
if (!first) throw new Error('no records');
const rowData = (over: Partial<SubmittalRowData>): SubmittalRowData => ({ ...first.data, ...over });

describe('rowContentKey', () => {
  it('ignores the position in the file and the order of keys', () => {
    const a = rowData({ customFields: { x: 1, y: 2 }, sourceRow: 3, sourceFileId: 'a' });
    const b = rowData({ customFields: { y: 2, x: 1 }, sourceRow: 9, sourceFileId: 'b' });
    expect(rowContentKey(a)).toBe(rowContentKey(b));
    expect(rowContentKey(a)).not.toBe(rowContentKey(rowData({ remarks: 'x' })));
  });

  it('is what the review fingerprint hashes, so a moved row keeps its decision', () => {
    const a = rowData({ sourceRow: 3 });
    const b = rowData({ sourceRow: 9 });
    expect(payloadHashOf(a)).toBe(payloadHashOf(b));
    expect(payloadHashOf(a)).not.toBe(payloadHashOf(rowData({ remarks: 'x' })));
  });
});
