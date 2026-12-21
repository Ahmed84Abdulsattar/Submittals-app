import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { PruneFileHistory, type FileHistory, type OldFile } from './prune-file-history.use-case';

const NOW = new Date('2026-12-24T03:25:00Z');
const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * 86_400_000);

const file = (id: string, over: Partial<OldFile> = {}): OldFile => ({
  id,
  projectId: 'p1',
  logType: 'SD',
  fileName: `${id}.xlsx`,
  storageRef: `sp:${id}`,
  updatedAt: daysAgo(120),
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

function fakeHistory(files: readonly OldFile[], refused: ReadonlySet<string> = new Set()) {
  const asked: Date[] = [];
  const forgotten: string[] = [];
  const history: FileHistory = {
    replacedBefore: (before) => {
      asked.push(before);
      return Promise.resolve(files);
    },
    forget: (f) => {
      if (refused.has(f.id)) return Promise.resolve(false);
      forgotten.push(f.id);
      return Promise.resolve(true);
    },
  };
  return { history, asked, forgotten };
}

describe('PruneFileHistory', () => {
  it('asks for files older than 90 days and forgets only those the rule allows', async () => {
    const files = [
      file('old'),
      file('newest of its log', { newest: true }),
      file('undo target', { undoTarget: true }),
      file('legacy', { source: 'LEGACY' }),
      file('read again last month', { lastActivityAt: daysAgo(30) }),
      file('rows point at it', { referencedByRows: true }),
      file('refused long ago', { status: 'REJECTED' }),
    ];
    const { history, asked, forgotten } = fakeHistory(files);
    expect(await new PruneFileHistory(history, new FixedClock(NOW)).execute()).toEqual({ deleted: 2, kept: 5 });
    expect(asked).toEqual([daysAgo(90)]);
    expect(forgotten).toEqual(['old', 'refused long ago']);
  });

  it('counts a file the database kept (busy log, changed since, still referenced) as kept', async () => {
    const { history, forgotten } = fakeHistory([file('a'), file('b')], new Set(['a']));
    expect(await new PruneFileHistory(history, new FixedClock(NOW)).execute()).toEqual({ deleted: 1, kept: 1 });
    expect(forgotten).toEqual(['b']);
  });

  it('forgets at most 500 files a night', async () => {
    const files = Array.from({ length: 501 }, (_, i) => file(`f${i}`));
    const { history, forgotten } = fakeHistory(files);
    expect((await new PruneFileHistory(history, new FixedClock(NOW)).execute()).deleted).toBe(500);
    expect(forgotten).toHaveLength(500);
  });
});
