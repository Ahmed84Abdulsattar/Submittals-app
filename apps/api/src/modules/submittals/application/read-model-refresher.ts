import { LOG_TYPES, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { RowView } from '../domain/row-model';
import { readModelOf, sameReadModel } from '../domain/row-views';
import { ROW_REPOSITORY, type ReadModelUpdate, type RowRepository } from './ports';
import { RowViewLoader } from './row-view-loader';

/**
 * Keeps the computed columns of the rows (revision state, status, discipline, group; ADR-0009) equal to what the rules
 * give for the effective values. Called inside the transaction of every sync and every correction, so the views and the
 * KPIs that read those columns never see a stale value. Writes only the rows whose columns changed, then counts the log
 * again for the project list (its own log only: a sync never waits for the sync of another project).
 */
@Injectable()
export class ReadModelRefresher {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
  ) {}

  /** After a correction: only the revisions of its Ref. can change. */
  async forRef(projectId: string, logType: LogType, submittalRef: string): Promise<void> {
    const { views } = await this.loader.forRef(projectId, logType, submittalRef);
    await this.persist(views);
    await this.rows.refreshLogKpis(projectId, logType);
  }

  /** After a sync or a legacy retirement: every row of the log type (or of the project). */
  async forProject(projectId: string, logType?: LogType): Promise<void> {
    await this.persist(await this.loader.fresh(projectId, logType));
    for (const type of logType === undefined ? LOG_TYPES : [logType]) await this.rows.refreshLogKpis(projectId, type);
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
