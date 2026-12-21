import { describe, expect, it } from 'vitest';
import { FILE_HISTORY_KEEP_DAYS, fileHistoryCutoff, mayForgetFile, type FileRetentionFacts } from './file-retention';

const NOW = new Date('2026-12-24T03:25:00Z');
const cutoff = fileHistoryCutoff(NOW);
const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * 86_400_000);

/** A SharePoint version replaced 120 days ago that nothing needs: forgettable. */
const old = (over: Partial<FileRetentionFacts> = {}): FileRetentionFacts => ({
  status: 'SUPERSEDED',
  source: 'UNIFIED',
  origin: 'SHAREPOINT',
  lastActivityAt: daysAgo(120),
  newest: false,
  undoTarget: false,
  undecided: false,
  referencedByRows: false,
  referencedByFiles: false,
  holdsOnlyCopyOfDecision: false,
  ...over,
});

describe('file history retention (N2, M5)', () => {
  it('keeps 90 days, a constant', () => {
    expect(FILE_HISTORY_KEEP_DAYS).toBe(90);
    expect(cutoff.toISOString()).toBe('2026-09-25T03:25:00.000Z');
  });

  it('forgets a replaced or refused file unused for more than 90 days that nothing needs', () => {
    expect(mayForgetFile(old(), cutoff)).toBe(true);
    expect(mayForgetFile(old({ status: 'REJECTED', origin: 'UPLOAD' }), cutoff)).toBe(true);
    expect(mayForgetFile(old({ lastActivityAt: daysAgo(90.01) }), cutoff)).toBe(true);
  });

  it('never a file in use, missing, waiting or of another status', () => {
    for (const status of ['ACTIVE', 'MISSING', 'PENDING', 'UNKNOWN']) expect(mayForgetFile(old({ status }), cutoff)).toBe(false);
  });

  it('never a legacy file (by row source or by origin)', () => {
    expect(mayForgetFile(old({ source: 'LEGACY' }), cutoff)).toBe(false);
    expect(mayForgetFile(old({ origin: 'LEGACY_UPLOAD' }), cutoff)).toBe(false);
  });

  it('not before 90 days after its last change or its last run, the cutoff itself included', () => {
    expect(mayForgetFile(old({ lastActivityAt: daysAgo(89) }), cutoff)).toBe(false);
    expect(mayForgetFile(old({ lastActivityAt: cutoff }), cutoff)).toBe(false);
  });

  it('never what the lists, undo or a pending decision rely on', () => {
    expect(mayForgetFile(old({ newest: true }), cutoff)).toBe(false);
    expect(mayForgetFile(old({ undoTarget: true }), cutoff)).toBe(false);
    expect(mayForgetFile(old({ undecided: true }), cutoff)).toBe(false);
  });

  it('never a file that rows, another file or the only copy of a review decision still point at', () => {
    expect(mayForgetFile(old({ referencedByRows: true }), cutoff)).toBe(false);
    expect(mayForgetFile(old({ referencedByFiles: true }), cutoff)).toBe(false);
    expect(mayForgetFile(old({ holdsOnlyCopyOfDecision: true }), cutoff)).toBe(false);
  });
});
