import { KPI_DIGEST_REVISION, type IsoDate, type LogType, type ProjectSettings } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { JOB_QUEUE, defineJob, type JobQueue } from '../../../platform/jobs';
import { RegisterIndexBusyError } from '../domain/errors';
import { REGISTER_INDEX_REVISION } from '../domain/register-index';
import {
  LOG_LOCK,
  PROJECT_SETTINGS_READER,
  UNIT_OF_WORK,
  type LogLock,
  type ProjectContext,
  type ProjectSettingsReader,
  type UnitOfWork,
} from './ports';
import { REGISTER_INDEX_STORE, type LogStampState, type RegisterIndexStore } from './register-index.port';
import { RegisterIndexer } from './register-indexer';
import { RowViewLoader } from './row-view-loader';
import { settingsHashOf } from './settings-hash';

/** Finds the stale logs and sends one `RegisterIndexLogJob` each (ADR-0029 section 2). */
export const RegisterIndexScanJob = defineJob<Record<string, never>>('submittals.register-index-scan', {
  concurrency: 'one-waiting-one-active',
});

/** Builds the register index of one log when it is stale; key `<projectId>:<logType>`, a duplicate waiting one dropped. */
export const RegisterIndexLogJob = defineJob<{ projectId: string; logType: LogType }>('submittals.register-index-log', {
  concurrency: 'one-waiting-one-active',
});

/** How long a register read may spend bringing stale logs up to date before it answers SERVICE_BUSY. */
export const REGISTER_FRESHNESS_BUDGET_MS = 8_000;

/** What a fresh index of a project's log must have been built for, apart from the log's version. */
export interface WantedStamp {
  readonly settingsHash: string;
  readonly businessDay: IsoDate;
  readonly rulesRevision: number;
  readonly digestRevision: number;
}

export const wantedStampOf = (settings: ProjectSettings, today: IsoDate): WantedStamp => ({
  settingsHash: settingsHashOf(settings),
  businessDay: today,
  rulesRevision: REGISTER_INDEX_REVISION,
  digestRevision: KPI_DIGEST_REVISION,
});

/**
 * Fresh: built for the log's current version, these settings, this business day and these rules (ADR-0029 section 2),
 * with a KPI digest of the current digest revision (ADR-0030 section 3).
 */
export function isFresh(state: LogStampState, wanted: WantedStamp): boolean {
  const { indexed } = state;
  return (
    indexed !== null &&
    indexed.logVersion === state.version &&
    indexed.settingsHash === wanted.settingsHash &&
    indexed.businessDay === wanted.businessDay &&
    indexed.rulesRevision === wanted.rulesRevision &&
    indexed.digestRevision === wanted.digestRevision &&
    indexed.hasKpiDigest
  );
}

/**
 * Keeps the register index answering only when it is exact. `ensure` is the guard before every register read; `refresh`
 * builds one log again when it is still stale once its lock is held (another request, the sync or the job may have done it).
 */
@Injectable()
export class RegisterFreshness {
  constructor(
    @Inject(REGISTER_INDEX_STORE) private readonly store: RegisterIndexStore,
    @Inject(RegisterIndexer) private readonly indexer: RegisterIndexer,
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(LOG_LOCK) private readonly lock: LogLock,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECT_SETTINGS_READER) private readonly projects: ProjectSettingsReader,
  ) {}

  /**
   * Before a read of one log type of `projects`: the stale logs are built again, each in its own transaction. Past the
   * budget, or behind a lock held too long, the worker is asked to catch up and the read answers RegisterIndexBusy.
   */
  async ensure(projects: readonly ProjectContext[], logType: LogType): Promise<void> {
    const started = this.clock.now().getTime();
    for (const project of await this.staleOf(projects, logType)) {
      if (this.clock.now().getTime() - started > REGISTER_FRESHNESS_BUDGET_MS) return this.busy();
      try {
        await this.refresh(project.id, logType, 'bounded');
      } catch (error) {
        if (error instanceof RegisterIndexBusyError) return this.busy();
        throw error;
      }
    }
  }

  /**
   * Builds the log again unless it is fresh once its lock is held. `bounded`: a request, which gives up after the lock's
   * bounded wait (RegisterIndexBusy); `wait`: the worker. Returns whether it built.
   */
  refresh(projectId: string, logType: LogType, wait: 'bounded' | 'wait'): Promise<boolean> {
    return this.unitOfWork.run(async () => {
      if (wait === 'wait') await this.lock.acquire(projectId, logType);
      else if (!(await this.lock.acquireWithin(projectId, logType))) throw new RegisterIndexBusyError();
      const [state] = await this.store.stampsOf([projectId], logType);
      if (state === undefined) return false;
      const project = await this.loader.project(projectId);
      if (isFresh(state, wantedStampOf(project.settings, this.clock.today()))) return false;
      await this.indexer.write(projectId, logType, await this.loader.freshLog(projectId, logType));
      return true;
    });
  }

  /** Every stale log the caller may see (the scan job runs as SYSTEM: every log), in one statement plus the settings. */
  async staleLogs(): Promise<{ projectId: string; logType: LogType }[]> {
    const states = await this.store.stampsOf(null, null);
    const projects = await this.projects.getMany([...new Set(states.map((s) => s.projectId))]);
    const byId = new Map(projects.map((p) => [p.id, p] as const));
    const today = this.clock.today();
    return states.flatMap((state) => {
      const project = byId.get(state.projectId);
      if (project === undefined || isFresh(state, wantedStampOf(project.settings, today))) return [];
      return [{ projectId: state.projectId, logType: state.logType }];
    });
  }

  private async staleOf(projects: readonly ProjectContext[], logType: LogType): Promise<ProjectContext[]> {
    if (projects.length === 0) return [];
    const today = this.clock.today();
    const states = new Map((await this.store.stampsOf(projects.map((p) => p.id), logType)).map((s) => [s.projectId, s] as const));
    return projects.filter((p) => {
      const state = states.get(p.id);
      return state !== undefined && !isFresh(state, wantedStampOf(p.settings, today));
    });
  }

  private async busy(): Promise<never> {
    await this.queue.send(RegisterIndexScanJob, {});
    throw new RegisterIndexBusyError();
  }
}
