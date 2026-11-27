import { describe, expect, it } from 'vitest';
import { MAX_IMPORT_BYTES } from './limits';
import { importUnified } from './unified/import-unified';

const options = { reportDate: '2026-10-19' };
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

describe('import limits (S-M1)', () => {
  it('rejects a file larger than the limit before parsing', () => {
    const big = new Uint8Array(MAX_IMPORT_BYTES + 1);
    big.set(ZIP_SIGNATURE);
    expect(importUnified(big, options).rejection?.code).toBe('TOO_LARGE');
  });

  it('rejects a file that is not a zip archive', () => {
    expect(importUnified(new Uint8Array([1, 2, 3, 4, 5]), options).rejection?.code).toBe('NOT_XLSX');
  });

  it('rejects a zip signature with a corrupt body', () => {
    const corrupt = new Uint8Array(64);
    corrupt.set(ZIP_SIGNATURE);
    expect(importUnified(corrupt, options).rejection?.code).toBe('NOT_XLSX');
  });
});
