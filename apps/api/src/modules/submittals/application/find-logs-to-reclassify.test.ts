import { describe, expect, it } from 'vitest';
import { testSettings } from '../domain/rows.fixture';
import type { ProjectContext, ProjectSettingsReader } from './ports';
import { FindLogsToReclassify, type ReclassifyStore } from './reclassify';

describe('FindLogsToReclassify', () => {
  it('reads the projects in one batched read and visits only the logs with a non-canonical discipline', async () => {
    const canonical = testSettings().disciplines[0]?.code ?? '';
    const store = {
      disciplinesInUse: () =>
        Promise.resolve([
          { projectId: 'p1', logType: 'SD' as const, discipline: canonical },
          { projectId: 'p1', logType: 'MS' as const, discipline: 'Structural' },
          { projectId: 'p1', logType: 'MS' as const, discipline: null },
          { projectId: 'gone', logType: 'SD' as const, discipline: 'OLD' },
        ]),
    } as unknown as ReclassifyStore;
    const asked: (readonly string[])[] = [];
    const p1: ProjectContext = { id: 'p1', code: 'P1', name: 'One', settings: testSettings() };
    const projects: ProjectSettingsReader = {
      get: () => Promise.reject(new TypeError('one read per project')),
      getMany: (ids) => (asked.push(ids), Promise.resolve([p1])),
    };
    expect(await new FindLogsToReclassify(store, projects).execute()).toEqual([{ projectId: 'p1', logType: 'MS' }]);
    expect(asked).toEqual([['p1', 'gone']]);
  });
});
