import type { LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { ProjectNotFoundError } from '../domain/errors';
import { RegisterFreshness } from './register-freshness';
import { REGISTER_INDEX_STORE, type RegisterIndexStore } from './register-index.port';
import { RegisterIndexer } from './register-indexer';

export interface RegisterIndexRebuild {
  /** Logs looked at. */
  readonly logs: number;
  /** Logs built. */
  readonly built: number;
}

/**
 * `register-index rebuild` (ADR-0029 section 9, the runbook after `migrate`): builds the register index of every stale
 * log (`all`: of every log, fresh or not), one transaction per log, so no user waits after a go-live. Run as SYSTEM.
 */
export abstract class RebuildRegisterIndex {
  abstract execute(scope: 'stale' | 'all', onLog?: (log: { projectId: string; logType: LogType }) => void): Promise<RegisterIndexRebuild>;
}

@Injectable()
export class RebuildRegisterIndexService extends RebuildRegisterIndex {
  constructor(
    @Inject(RegisterFreshness) private readonly freshness: RegisterFreshness,
    @Inject(RegisterIndexer) private readonly indexer: RegisterIndexer,
    @Inject(REGISTER_INDEX_STORE) private readonly store: RegisterIndexStore,
  ) {
    super();
  }

  async execute(
    scope: 'stale' | 'all',
    onLog: (log: { projectId: string; logType: LogType }) => void = () => undefined,
  ): Promise<RegisterIndexRebuild> {
    const logs = scope === 'all' ? await this.store.stampsOf(null, null) : await this.freshness.staleLogs();
    let built = 0;
    for (const { projectId, logType } of logs) {
      onLog({ projectId, logType });
      try {
        if (scope === 'all') await this.indexer.rebuild(projectId, logType);
        const done = scope === 'all' || (await this.freshness.refresh(projectId, logType, 'wait'));
        if (done) built += 1;
      } catch (error) {
        if (!(error instanceof ProjectNotFoundError)) throw error;
      }
    }
    return { logs: logs.length, built };
  }
}
