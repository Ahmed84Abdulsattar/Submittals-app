import { describe, expect, it, vi } from 'vitest';
import type { ParsedFile } from './parse-file';
import { fileWriteOf, type RunContext } from './run-context';

const figures = vi.hoisted(() => ({ calls: [] as unknown[] }));

vi.mock('@innovo/importer', () => ({
  dashboardFiguresOf: (input: unknown) => {
    figures.calls.push(input);
    return { excel: {}, app: {} };
  },
}));

/** Only what fileWriteOf reads; the rest of a parse does not matter here. */
const parsed = {
  logType: 'SD',
  source: 'UNIFIED',
  templateVersion: 'unified-v1',
  profileId: null,
  fileLastSaved: null,
  dashboard: { totalSubmitted: 3 },
  lists: { categories: [] },
  rejection: null,
  records: [],
} as unknown as ParsedFile;

const context = (now: Date, today: string) =>
  ({
    fileId: 'f1',
    origin: 'UPLOAD',
    sharepoint: null,
    sha256: 'abc',
    fileName: 'i128 SD.xlsx',
    sizeBytes: 10,
    storageKey: null,
    runId: 'r1',
    replacesFileId: null,
    createdBy: null,
    parsed,
    now,
    today,
  }) as unknown as RunContext;

describe('the Dashboard-sheet comparison of a file (ADR-0027)', () => {
  it('counts with the business day of the run, not the UTC date of the moment it ran', () => {
    // 22:00 UTC on the 19th is already the 20th in Asia/Dubai: the comparison must use the 20th.
    fileWriteOf(context(new Date('2026-10-19T22:00:00.000Z'), '2026-10-20'), null, 'ACTIVE');
    expect(figures.calls).toEqual([expect.objectContaining({ today: '2026-10-20' })]);
  });
});
