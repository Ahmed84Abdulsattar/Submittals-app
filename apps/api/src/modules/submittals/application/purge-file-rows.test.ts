import type { LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import type { UnitOfWork } from '../../../platform/persistence';
import type { LogRowWriter } from './ports';
import type { ReadModelRefresher } from './read-model-refresher';
import { PurgeFileRows } from './sync-log';

const uow: UnitOfWork = { run: (work) => work() };

describe('PurgeFileRows (D32)', () => {
  it('deletes the rows of the file through the writer and recomputes the revision state of the logs it touched', async () => {
    const purged: string[] = [];
    const refreshed: string[] = [];
    const writer = {
      purgeByFile: (fileId: string) => {
        purged.push(fileId);
        return Promise.resolve([
          { projectId: 'p1', logType: 'MS' as LogType, rows: 3 },
          { projectId: 'p1', logType: 'SD' as LogType, rows: 2 },
        ]);
      },
    } as unknown as LogRowWriter;
    const refresher = {
      forProject: (projectId: string, logType?: LogType) => {
        refreshed.push(`${projectId}:${logType ?? '*'}`);
        return Promise.resolve();
      },
    } as unknown as ReadModelRefresher;
    const count = await new PurgeFileRows(uow, writer, refresher).execute('file-1');
    expect(count).toBe(5);
    expect(purged).toEqual(['file-1']);
    expect(refreshed).toEqual(['p1:MS', 'p1:SD']);
  });

  it('a file without rows changes nothing', async () => {
    const writer = { purgeByFile: () => Promise.resolve([]) } as unknown as LogRowWriter;
    const refresher = { forProject: () => Promise.reject(new TypeError('must not refresh')) } as unknown as ReadModelRefresher;
    expect(await new PurgeFileRows(uow, writer, refresher).execute('none')).toBe(0);
  });
});
