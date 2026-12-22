import { fallbackDiscipline, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { logsToReclassify, reclassificationsOf, type DisciplineInUse, type Reclassification } from '../domain/reclassify';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/persistence';
import {
  LOG_LOCK,
  PROJECT_SETTINGS_READER,
  ROW_REPOSITORY,
  type LogLock,
  type ProjectSettingsReader,
  type RowRepository,
} from './ports';
import { RegisterIndexer } from './register-indexer';
import { RowViewLoader } from './row-view-loader';

/** Storage side of the D48 backfill: the distinct stored disciplines, and the write of discipline + warning codes. */
export interface ReclassifyStore {
  /** Distinct (project, log type, stored discipline) over every row (live, retired, removed). */
  disciplinesInUse(): Promise<DisciplineInUse[]>;
  /** Writes ONLY the computed discipline and the warning codes (never an Excel input). */
  writeClassifications(changes: readonly Reclassification[]): Promise<void>;
}
export const RECLASSIFY_STORE = Symbol('RECLASSIFY_STORE');

/**
 * Re-runs the classification over the stored inputs of one log (ADR-0017 A7) and rewrites the rows whose discipline or
 * classification warnings changed, in one transaction under the lock of the log, then counts the log again and writes
 * its register index. Idempotent:
 * a second run writes nothing. Returns how many rows changed.
 */
@Injectable()
export class ReclassifyLog {
  constructor(
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(RECLASSIFY_STORE) private readonly store: ReclassifyStore,
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(LOG_LOCK) private readonly lock: LogLock,
    @Inject(RegisterIndexer) private readonly indexer: RegisterIndexer,
  ) {}

  execute(projectId: string, logType: LogType): Promise<number> {
    return this.unitOfWork.run(async () => {
      await this.lock.acquire(projectId, logType);
      const log = await this.loader.freshLog(projectId, logType);
      const changes = reclassificationsOf(log.views);
      if (changes.length === 0) return 0;
      await this.store.writeClassifications(changes);
      await this.rows.refreshLogKpis(projectId, logType);
      // The writes moved the log's version: stamp the index again (the values it holds did not change, ADR-0029).
      await this.indexer.write(projectId, logType, log);
      return changes.length;
    });
  }
}

/** The logs that still store a discipline outside their project's canonical ones (what the backfill must visit). */
@Injectable()
export class FindLogsToReclassify {
  constructor(
    @Inject(RECLASSIFY_STORE) private readonly store: ReclassifyStore,
    @Inject(PROJECT_SETTINGS_READER) private readonly projects: ProjectSettingsReader,
  ) {}

  async execute(): Promise<{ projectId: string; logType: LogType }[]> {
    const inUse = await this.store.disciplinesInUse();
    const codes = new Map<string, ReadonlySet<string>>();
    // One batched read of every project with a stored discipline (projects that no longer exist are left out).
    for (const project of await this.projects.getMany([...new Set(inUse.map((d) => d.projectId))])) {
      const { disciplines } = project.settings;
      // Without a fallback in the set an unknown stays "?": count it as done, or it would be visited forever.
      codes.set(project.id, new Set([...disciplines.map((d) => d.code), fallbackDiscipline(disciplines)]));
    }
    return logsToReclassify(inUse, (id) => codes.get(id));
  }
}
