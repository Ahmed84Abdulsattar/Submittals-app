import { LOG_TYPES, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { RowView } from '../domain/row-model';
import { readModelOf, sameReadModel } from '../domain/row-views';
import { ROW_REPOSITORY, type ReadModelUpdate, type RowRepository } from './ports';
import { RegisterIndexer } from './register-indexer';
import { RowViewLoader, type FreshLog } from './row-view-loader';

/**
 * Keeps the computed columns of the rows (revision state, status, discipline, group; ADR-0009) equal to what the rules
 * give for the effective values. Called inside the transaction of every sync and every correction, so the views and the
 * KPIs that read those columns never see a stale value. Writes only the rows whose columns changed, then counts the log
 * again for the project list (its own log only: a sync never waits for the sync of another project), then writes the
 * log's register index (ADR-0029), last, so the index is stamped with the version of every write before it.
 */
@Injectable()
export class ReadModelRefresher {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(RegisterIndexer) private readonly indexer: RegisterIndexer,
  ) {}

  /**
   * After a correction of a row of `submittalRef`: only the revisions of that Ref. change their columns, but the register
   * index needs the whole log (its option values; ADR-0029 section 2), so the whole log is read once for both. Rows of
   * other Refs evaluate as before and are not written.
   */
  async forRef(projectId: string, logType: LogType, submittalRef: string): Promise<void> {
    void submittalRef;
    await this.forProject(projectId, logType);
  }

  /** After a sync or a legacy retirement: every row of the log type (or of the project). */
  async forProject(projectId: string, logType?: LogType): Promise<void> {
    const log: FreshLog = await this.loader.freshLog(projectId, logType);
    await this.persist(log.views);
    const types = logType === undefined ? LOG_TYPES : [logType];
    for (const type of types) await this.rows.refreshLogKpis(projectId, type);
    for (const type of types) await this.indexer.write(projectId, type, log);
  }

  private async persist(views: readonly RowView[]): Promise<void> {
    const updates: ReadModelUpdate[] = [];
    for (const view of views) {
      const model = readModelOf(view);
      if (!sameReadModel(model, view.stored.readModel)) updates.push({ id: view.stored.id, model });
    }
    if (updates.length > 0) await this.rows.updateReadModels(updates);
  }
}
