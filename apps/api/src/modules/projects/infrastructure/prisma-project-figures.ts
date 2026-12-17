import { Inject, Injectable } from '@nestjs/common';
import { LOG_TYPES, type LogType, type ProjectSyncStatus } from '@innovo/contracts';
import { TransactionRunner, kpiLatestCountsOfProjects, type DbClient } from '../../../database';
import type { ProjectFigures } from '../application';
import { summariseCounts, syncStateOf, type ProjectCounts, type RunState } from '../domain';
import { onlyUuids } from './uuid';

/** Runs that do not describe the state of the data (see `syncStateOf`); left out of the query. */
const IGNORED_RUNS: readonly RunState[] = ['DRY_RUN', 'DISCARDED', 'RUNNING'];

/**
 * Figures of the project list: counts of latest rows from the KPI read model (`mv_kpi_latest`, counts only; the rate
 * is computed in the domain) and the sync state from the newest finished run of each (log type, source).
 */
@Injectable()
export class PrismaProjectFigures implements ProjectFigures {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  /** P1: one statement for all the projects (`project_id = ANY`), not one per project. */
  async countsOf(projectIds: readonly string[], logType: LogType): Promise<Map<string, ProjectCounts>> {
    const ids = onlyUuids(projectIds);
    const rows = await kpiLatestCountsOfProjects(this.db, { projectIds: ids, logType });
    const byProject = new Map<string, typeof rows>(ids.map((id) => [id, []]));
    for (const row of rows) byProject.get(row.projectId)?.push(row);
    return new Map(ids.map((id) => [id, summariseCounts(byProject.get(id) ?? [])] as const));
  }

  /**
   * I1: answered from the ACTIVE source files alone (an index read), not from the rows (a parallel seq scan of
   * submittal_rows). Same meaning: live rows of a log always come from an ACTIVE file of that log; a file leaves ACTIVE
   * only when another file of the log takes it over, or once its rows are soft-removed (undo), purged (delete) or retired
   * (legacy switch). An ACTIVE file whose rows were all removed still shows its log, as before.
   */
  async logTypesOf(projectIds: readonly string[]): Promise<Map<string, LogType[]>> {
    const ids = onlyUuids(projectIds);
    const files = await this.db.sourceFile.groupBy({
      by: ['projectId', 'logType'],
      where: { projectId: { in: ids }, status: 'ACTIVE' },
    });
    const present = new Set(files.map((r) => `${r.projectId ?? ''}:${r.logType}`));
    return new Map(ids.map((id) => [id, LOG_TYPES.filter((lt) => present.has(`${id}:${lt}`))] as const));
  }

  async oldFormatImportedAt(projectIds: readonly string[]): Promise<Map<string, Date>> {
    const runs = await this.db.syncRun.groupBy({
      by: ['projectId'],
      where: { projectId: { in: onlyUuids(projectIds) }, source: 'LEGACY', dryRun: false, status: { in: ['SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS'] } },
      _max: { finishedAt: true },
    });
    return new Map(runs.flatMap((r) => (r.projectId === null || r._max.finishedAt === null ? [] : [[r.projectId, r._max.finishedAt] as const])));
  }

  async syncStatusOf(projectIds: readonly string[]): Promise<Map<string, ProjectSyncStatus>> {
    const ids = onlyUuids(projectIds);
    const runs = await this.db.syncRun.findMany({
      where: { projectId: { in: ids }, dryRun: false, status: { notIn: [...IGNORED_RUNS] } },
      select: { projectId: true, logType: true, source: true, status: true },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    });
    const newest = new Map<string, Map<string, RunState>>();
    for (const run of runs) {
      if (run.projectId === null) continue;
      const perProject = newest.get(run.projectId) ?? new Map<string, RunState>();
      const key = `${run.logType}:${run.source}`;
      if (!perProject.has(key)) perProject.set(key, run.status);
      newest.set(run.projectId, perProject);
    }
    return new Map(
      ids.map((id) => [id, syncStateOf([...(newest.get(id)?.values() ?? [])])] as const),
    );
  }
}
