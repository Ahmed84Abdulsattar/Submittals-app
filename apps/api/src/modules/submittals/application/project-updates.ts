import { MAX_UPDATE_ITEMS, type DataChecks, type DataChecksQuery, type ProjectUpdates, type UpdatesQuery } from '@innovo/contracts';
import { checkRows, latestFile, lookAlikeSubcontractors, periodStart, updatesSince } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { RowViewLoader } from './row-view-loader';
import { SUBMITTAL_CHANGE_STORE, type SubmittalChangeStore } from './submittal-history';

/** GET /projects/{id}/updates: what the files changed in one log since its latest file, or in the last days. */
@Injectable()
export class GetProjectUpdates {
  constructor(
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(SUBMITTAL_CHANGE_STORE) private readonly changes: SubmittalChangeStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, { logType, period }: UpdatesQuery): Promise<ProjectUpdates> {
    const { project, views } = await this.loader.forProject(projectId, { retired: false, removed: true, logType });
    const rows = views.map(({ stored, ev }) => ({ id: stored.id, createdAt: stored.createdAt, removedAt: stored.removedAt, fileName: stored.sourceFile.name, ev }));
    const lastFile = latestFile(rows, await this.changes.newest(projectId, logType));
    const since = periodStart(period, lastFile, this.clock.now().toISOString());
    if (since === null) return { logType, period, lastFile, groups: [] };
    const groups = updatesSince({
      rows,
      changes: await this.changes.listSince(projectId, logType, since),
      since,
      settings: project.settings,
    });
    return {
      logType,
      period,
      lastFile,
      groups: groups.map(({ id, items }) => ({ id, count: items.length, items: items.slice(0, MAX_UPDATE_ITEMS) })),
    };
  }
}

/** GET /projects/{id}/data-checks: the mistakes of one log, and look-alike subcontractor names over every log. */
@Injectable()
export class GetDataChecks {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {}

  async execute(projectId: string, { logType }: DataChecksQuery): Promise<DataChecks> {
    const { project, views } = await this.loader.forProject(projectId, { retired: false, removed: false });
    const own = views.filter((v) => v.stored.data.logType === logType);
    const { rows, groups } = checkRows(
      own.map(({ stored, ev }) => ({
        id: stored.id,
        excel: stored.data,
        ev,
        warnings: stored.warnings,
        fileName: stored.sourceFile.name,
        sheet: stored.sheet,
      })),
    );
    const names = views.map((v) => v.stored.data.subcontractor);
    return {
      logType,
      rows,
      groups: groups.map(({ id, items }) => ({ id, count: items.length, items: items.slice(0, MAX_UPDATE_ITEMS) })),
      lookAlikes: lookAlikeSubcontractors(names, project.settings.subcontractorAliases).slice(0, MAX_UPDATE_ITEMS),
    };
  }
}
