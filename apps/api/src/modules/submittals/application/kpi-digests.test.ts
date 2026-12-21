import { KPI_DIGEST_REVISION, digestOf, type KpiDigest, type LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { RegisterIndexBusyError } from '../domain/errors';
import { storedRow, testSettings, TODAY } from '../domain/rows.fixture';
import { viewRows } from '../domain/row-views';
import { KpiDigests } from './kpi-digests';
import type { ProjectContext } from './ports';
import type { RegisterIndexStore, StoredKpiDigest } from './register-index.port';
import { kpiDigestOfLog } from './register-indexer';
import type { RegisterPages } from './register-pages';

const SETTINGS = testSettings();
const contextOf = (id: string): ProjectContext => ({ id, code: id, name: id, settings: SETTINGS });

function digestOfOneRow(ref: string): KpiDigest {
  const views = viewRows([storedRow({ submittalRef: ref })], [], SETTINGS, TODAY);
  return kpiDigestOfLog('SD', views);
}

function world(stored: StoredKpiDigest[]) {
  const steps: string[] = [];
  const pages = {
    ready: (ids: readonly string[], logType: LogType) => {
      steps.push(`ready:${ids.join(',')}:${logType}`);
      const unique = [...new Set(ids)];
      return Promise.resolve({ ids: unique, byId: new Map(unique.map((id) => [id, contextOf(id)] as const)) });
    },
  } as unknown as RegisterPages;
  const store = {
    kpiDigestsOf: (ids: readonly string[], logType: LogType) => {
      steps.push(`read:${ids.join(',')}:${logType}`);
      return Promise.resolve(stored.filter((s) => ids.includes(s.projectId)));
    },
  } as unknown as RegisterIndexStore;
  return { steps, digests: new KpiDigests(pages, store, new FixedClock(new Date(`${TODAY}T12:00:00Z`))) };
}

describe('KpiDigests (ADR-0030 section 3)', () => {
  it('runs the register guard first, then reads the stored digests in the order of the projects, each once', async () => {
    const [a, b] = [digestOfOneRow('A-1'), digestOfOneRow('B-1')];
    const { steps, digests } = world([
      { projectId: 'p1', digestRevision: KPI_DIGEST_REVISION, digest: a },
      { projectId: 'p2', digestRevision: KPI_DIGEST_REVISION, digest: b },
    ]);
    const result = await digests.of(['p2', 'p1', 'p2'], 'MS');
    expect(steps).toEqual(['ready:p2,p1,p2:MS', 'read:p2,p1:MS']);
    expect([...result.keys()]).toEqual(['p2', 'p1']);
    expect(result.get('p1')).toBe(a);
    expect(result.get('p2')).toBe(b);
  });

  it('gives a log without a stored digest (no rows ever) the digest of no rows', async () => {
    const { digests } = world([]);
    const result = await digests.of(['p1'], 'SD');
    expect(result.get('p1')).toEqual(digestOf({ rows: [], settings: SETTINGS }, { today: TODAY, filter: { logTypes: ['SD'] } }));
    expect(result.get('p1')?.tally.total).toBe(0);
  });

  it('answers busy rather than mix a digest of another revision', async () => {
    const { digests } = world([{ projectId: 'p1', digestRevision: KPI_DIGEST_REVISION + 1, digest: digestOfOneRow('A-1') }]);
    await expect(digests.of(['p1'], 'SD')).rejects.toBeInstanceOf(RegisterIndexBusyError);
  });
});
