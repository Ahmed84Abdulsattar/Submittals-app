import { KPI_DIGEST_REVISION, type LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import type { Clock } from '../../../platform/clock';
import type { JobQueue } from '../../../platform/jobs';
import { RegisterIndexBusyError } from '../domain/errors';
import { REGISTER_INDEX_REVISION } from '../domain/register-index';
import { testSettings, TODAY } from '../domain/rows.fixture';
import type { UnitOfWork } from '../../../platform/persistence';
import type { LogLock, ProjectContext, ProjectSettingsReader } from './ports';
import { REGISTER_FRESHNESS_BUDGET_MS, RegisterFreshness, isFresh, wantedStampOf } from './register-freshness';
import type { LogStampState, RegisterIndexStore } from './register-index.port';
import type { RegisterIndexer } from './register-indexer';
import type { RowViewLoader } from './row-view-loader';

const SETTINGS = testSettings();
const WANTED = wantedStampOf(SETTINGS, TODAY);
const contextOf = (id: string): ProjectContext => ({ id, code: id, name: id, settings: SETTINGS });
const fresh = (projectId: string, version = '5'): LogStampState => ({
  projectId,
  logType: 'SD',
  version,
  indexed: { logVersion: version, ...WANTED, hasKpiDigest: true },
});

describe('isFresh (ADR-0029 section 2)', () => {
  it('is fresh only when version, settings, day and rules all match', () => {
    const state = fresh('p1');
    expect(isFresh(state, WANTED)).toBe(true);
    expect(isFresh({ ...state, version: '6' }, WANTED)).toBe(false);
    expect(isFresh(state, { ...WANTED, settingsHash: 'other' })).toBe(false);
    expect(isFresh(state, { ...WANTED, businessDay: '2026-10-20' })).toBe(false);
    expect(isFresh(state, { ...WANTED, rulesRevision: REGISTER_INDEX_REVISION + 1 })).toBe(false);
    expect(isFresh({ ...state, indexed: null }, WANTED)).toBe(false);
  });

  it('is stale without a KPI digest or with one of another revision (ADR-0030 section 3)', () => {
    const state = fresh('p1');
    const indexed = { logVersion: '5', ...WANTED, hasKpiDigest: true };
    expect(WANTED.digestRevision).toBe(KPI_DIGEST_REVISION);
    expect(isFresh({ ...state, indexed: { ...indexed, hasKpiDigest: false } }, WANTED)).toBe(false);
    expect(isFresh({ ...state, indexed: { ...indexed, digestRevision: KPI_DIGEST_REVISION - 1 } }, WANTED)).toBe(false);
    expect(isFresh(state, { ...WANTED, digestRevision: KPI_DIGEST_REVISION + 1 })).toBe(false);
  });
});

function world(states: LogStampState[], options: { lockBusy?: boolean; msPerBuild?: number } = {}) {
  const steps: string[] = [];
  let now = 0;
  const clock = { now: () => new Date(now), today: () => TODAY } as Clock;
  const store = {
    stampsOf: (ids: readonly string[] | null, logType: LogType | null) =>
      Promise.resolve(states.filter((s) => (ids === null || ids.includes(s.projectId)) && (logType === null || s.logType === logType))),
  } as unknown as RegisterIndexStore;
  const indexer = {
    write: (projectId: string) => {
      steps.push(`build ${projectId}`);
      now += options.msPerBuild ?? 0;
      const at = states.findIndex((s) => s.projectId === projectId);
      states[at] = fresh(projectId, states[at]?.version);
      return Promise.resolve();
    },
  } as unknown as RegisterIndexer;
  const loader = {
    project: (id: string) => Promise.resolve(contextOf(id)),
    freshLog: (id: string) => Promise.resolve({ project: contextOf(id), today: TODAY, views: [] }),
  } as unknown as RowViewLoader;
  const uow: UnitOfWork = { run: (work) => work() };
  const lock: LogLock = {
    acquire: (p) => Promise.resolve(void steps.push(`lock ${p}`)),
    acquireWithin: (p) => Promise.resolve((steps.push(`lock-within ${p}`), options.lockBusy !== true)),
  };
  const queue = { send: (job: { name: string }) => Promise.resolve((steps.push(`send ${job.name}`), 'job-1')) } as unknown as JobQueue;
  const projects: ProjectSettingsReader = {
    get: (id) => Promise.resolve(contextOf(id)),
    getMany: (ids) => Promise.resolve(ids.filter((id) => id !== 'gone').map(contextOf)),
  };
  return { steps, freshness: new RegisterFreshness(store, indexer, loader, uow, lock, queue, clock, projects) };
}

describe('RegisterFreshness.ensure', () => {
  it('builds only the stale logs, each under its bounded lock, and lets the read go on', async () => {
    const { steps, freshness } = world([fresh('p1'), { ...fresh('p2'), version: '9' }, { ...fresh('p3'), indexed: null }]);
    await freshness.ensure(['p1', 'p2', 'p3'].map(contextOf), 'SD');
    expect(steps).toEqual(['lock-within p2', 'build p2', 'lock-within p3', 'build p3']);
  });

  it('does not build again what another writer brought up to date while it waited for the lock', async () => {
    const states = [{ ...fresh('p1'), version: '9' }];
    const { steps, freshness } = world(states);
    const contexts = [contextOf('p1')];
    const ensuring = freshness.ensure(contexts, 'SD');
    states[0] = fresh('p1', '9');
    await ensuring;
    expect(steps).toEqual(['lock-within p1']);
  });

  it('past its budget asks the worker to catch up and answers busy', async () => {
    const stale = ['p1', 'p2', 'p3'].map((p) => ({ ...fresh(p), indexed: null }));
    const { steps, freshness } = world(stale, { msPerBuild: REGISTER_FRESHNESS_BUDGET_MS / 2 + 1 });
    await expect(freshness.ensure(['p1', 'p2', 'p3'].map(contextOf), 'SD')).rejects.toBeInstanceOf(RegisterIndexBusyError);
    expect(steps).toEqual(['lock-within p1', 'build p1', 'lock-within p2', 'build p2', 'send submittals.register-index-scan']);
  });

  it('behind a lock held past the bounded wait answers busy too', async () => {
    const { steps, freshness } = world([{ ...fresh('p1'), indexed: null }], { lockBusy: true });
    await expect(freshness.ensure([contextOf('p1')], 'SD')).rejects.toBeInstanceOf(RegisterIndexBusyError);
    expect(steps).toEqual(['lock-within p1', 'send submittals.register-index-scan']);
  });
});

describe('RegisterFreshness.staleLogs (the scan job)', () => {
  it('lists every stale log of a project that still exists', async () => {
    const states = [fresh('p1'), { ...fresh('p2'), indexed: null }, { ...fresh('gone'), indexed: null }];
    expect(await world(states).freshness.staleLogs()).toEqual([{ projectId: 'p2', logType: 'SD' }]);
  });
});
