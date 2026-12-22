import type { LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import type { UnitOfWork } from '../../../platform/persistence';
import type { LogLock, LogRowWriter } from './ports';
import type { ReadModelRefresher } from './read-model-refresher';
import { RestoreLegacyRows } from './sync-log';

describe('RestoreLegacyRows (ADR-0011 A4)', () => {
  it('locks the log, brings back the rows of that one switch, then recomputes the log, in one unit of work', async () => {
    const steps: string[] = [];
    const step = <T>(text: string, value: T) => (steps.push(text), Promise.resolve(value));
    const uow: UnitOfWork = {
      run: async (work) => {
        steps.push('begin');
        const result = await work();
        steps.push('commit');
        return result;
      },
    };
    const lock = { acquire: (p: string, log: LogType) => step(`lock ${p} ${log}`, undefined) } as unknown as LogLock;
    const writer = { restoreRetired: (p: string, log: LogType, run: string) => step(`restore ${p} ${log} ${run}`, 905) } as unknown as LogRowWriter;
    const refresher = { forProject: (p: string, log?: LogType) => step(`refresh ${p} ${log ?? '*'}`, undefined) } as unknown as ReadModelRefresher;
    expect(await new RestoreLegacyRows(uow, writer, refresher, lock).execute('p1', 'SD', 'run-1')).toBe(905);
    expect(steps).toEqual(['begin', 'lock p1 SD', 'restore p1 SD run-1', 'refresh p1 SD', 'commit']);
  });
});
