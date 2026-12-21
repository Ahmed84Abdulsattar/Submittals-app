import { describe, expect, it, vi } from 'vitest';
import { evaluateLog, isInScope } from '../domain/evaluated-log';
import { storedRow, testSettings } from '../domain/rows.fixture';
import { LogCache, OVERFLOW_WARNING_EVERY_MS } from './log-cache';

const DAY = '2026-10-19';

const logOf = (rows: number) =>
  evaluateLog({
    logType: 'SD',
    rows: Array.from({ length: rows }, (_, i) => storedRow({ submittalRef: `SD-${i}` })),
    corrections: [],
    settings: testSettings(),
    today: DAY,
  });

describe('LogCache', () => {
  it('answers only for the exact stamp, and not after ten minutes', () => {
    const cache = new LogCache(10);
    const log = logOf(1);
    cache.put('p1:SD', 'v1', log, 0);
    expect(cache.get('p1:SD', 'v1', 1)).toBe(log);
    expect(cache.get('p1:SD', 'v2', 1)).toBeNull();
    expect(cache.get('p2:SD', 'v1', 1)).toBeNull();
    expect(cache.get('p1:SD', 'v1', 11 * 60_000)).toBeNull();
  });

  it('drops the longest unused logs once it holds too many rows', () => {
    const cache = new LogCache(5);
    cache.put('a', 'v', logOf(2), 0);
    cache.put('b', 'v', logOf(2), 0);
    cache.get('a', 'v', 1);
    cache.put('c', 'v', logOf(2), 1);
    expect(['a', 'b', 'c'].map((key) => cache.get(key, 'v', 1) !== null)).toEqual([true, false, true]);
  });

  it('replaces a log in place, keeps none that is larger than the cache, and counts an empty log', () => {
    const cache = new LogCache(3);
    cache.put('a', 'v1', logOf(2), 0);
    cache.put('a', 'v2', logOf(3), 0);
    expect(cache.get('a', 'v2', 0)?.views).toHaveLength(3);
    cache.put('a', 'v3', logOf(4), 0);
    expect(cache.get('a', 'v3', 0)).toBeNull();
    for (const key of ['w', 'x', 'y', 'z']) cache.put(key, 'v', logOf(0), 0);
    expect(cache.get('w', 'v', 0)).toBeNull();
    expect(cache.get('z', 'v', 0)).not.toBeNull();
  });
});

describe('LogCache: a request past the cache (M1)', () => {
  it('warns with the row count and the cache size when one request needs more rows than it keeps', () => {
    const warn = vi.fn();
    const cache = new LogCache(5, warn);
    cache.noteRequest([logOf(2), logOf(3)], 0);
    expect(warn).not.toHaveBeenCalled();
    cache.noteRequest([logOf(2), logOf(3), logOf(0)], 0);
    expect(warn).toHaveBeenCalledExactlyOnceWith(6, 5);
  });

  it('once an hour per process at most, and changes nothing else', () => {
    const warn = vi.fn();
    const cache = new LogCache(5, warn);
    const big = logOf(4);
    cache.put('a', 'v', big, 0);
    for (const now of [0, 1, OVERFLOW_WARNING_EVERY_MS - 1]) cache.noteRequest([logOf(6)], now);
    expect(warn).toHaveBeenCalledTimes(1);
    cache.noteRequest([logOf(7)], OVERFLOW_WARNING_EVERY_MS);
    expect(warn).toHaveBeenLastCalledWith(7, 5);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(cache.get('a', 'v', 1)).toBe(big);
    expect(OVERFLOW_WARNING_EVERY_MS).toBe(60 * 60_000);
  });
});

describe('evaluateLog', () => {
  const at = '2026-10-01T00:00:00.000Z';
  const live = storedRow({ submittalRef: 'SD-1', rev: 1 });
  const removed = storedRow({ submittalRef: 'SD-1', rev: 0 }, { removedAt: at });
  const retired = storedRow({ submittalRef: 'SD-2' }, { retiredAt: at });
  const log = evaluateLog({ logType: 'SD', rows: [live, removed, retired], corrections: [], settings: testSettings(), today: DAY });

  it('evaluates every row; a screen selects by scope', () => {
    expect(log.views).toHaveLength(3);
    const shown = (scope: { retired: boolean; removed: boolean }) => log.views.filter((v) => isInScope(v.stored, scope)).length;
    expect(shown({ retired: false, removed: false })).toBe(1);
    expect(shown({ retired: true, removed: false })).toBe(2);
    expect(shown({ retired: false, removed: true })).toBe(2);
  });

  it('counts the revisions without the removed rows, and gives the reports no removed row', () => {
    expect(log.revisions({ logType: 'SD', submittalRef: 'SD-1' })).toBe(1);
    expect(log.reportRows().map((r) => r.submittalRef)).toEqual(['SD-1', 'SD-2']);
    expect(log.reportRows()).toBe(log.reportRows());
  });
});
