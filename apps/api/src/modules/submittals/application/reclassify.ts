import { fallbackDiscipline, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { logsToReclassify, reclassificationsOf, type DisciplineInUse, type Reclassification } from '../domain/reclassify';
import {
  LOG_LOCK,
  PROJECT_SETTINGS_READER,
  ROW_REPOSITORY,
  UNIT_OF_WORK,
  type LogLock,
  type ProjectSettingsReader,
  type RowRepository,
  type UnitOfWork,
} from './ports';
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
 * classification warnings changed, in one transaction under the lock of the log, then counts the log again. Idempotent:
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
  ) {}

  execute(projectId: string, logType: LogType): Promise<number> {
    return this.unitOfWork.run(async () => {
      await this.lock.acquire(projectId, logType);
      const changes = reclassificationsOf(await this.loader.fresh(projectId, logType));
      if (changes.length === 0) return 0;
      await this.store.writeClassifications(changes);
      await this.rows.refreshLogKpis(projectId, logType);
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
    for (const projectId of new Set(inUse.map((d) => d.projectId))) {
      const project = await this.projects.get(projectId);
      if (project === null) continue;
      const { disciplines } = project.settings;
      // Without a fallback in the set an unknown stays "?": count it as done, or it would be visited forever.
      codes.set(projectId, new Set([...disciplines.map((d) => d.code), fallbackDiscipline(disciplines)]));
    }
    return logsToReclassify(inUse, (id) => codes.get(id));
  }
}
