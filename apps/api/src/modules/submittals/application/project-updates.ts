import type { DataChecks, DataChecksQuery, PortfolioUpdates, PortfolioUpdatesQuery, ProjectUpdates, UpdatesQuery } from '@innovo/contracts';
import { checkRows, countUpdates, latestFile, lookAlikeSubcontractors, pageGroups, periodStart, sumUpdates, updatesSince } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import type { RowView } from '../domain/row-model';
import { RowViewLoader } from './row-view-loader';
import { SUBMITTAL_CHANGE_STORE, type SubmittalChangeStore } from './submittal-history';

const toLogged = ({ stored, ev }: RowView) => ({
  id: stored.id,
  createdAt: stored.createdAt,
  removedAt: stored.removedAt,
  fileName: stored.sourceFile.name,
  ev,
});

/** GET /projects/{id}/updates: what the files changed in one log since its latest file, or in the last days. */
@Injectable()
export class GetProjectUpdates {
  constructor(
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(SUBMITTAL_CHANGE_STORE) private readonly changes: SubmittalChangeStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, query: UpdatesQuery): Promise<ProjectUpdates> {
    const { logType, period } = query;
    const { project, views } = await this.loader.forProject(projectId, { retired: false, removed: true, logType });
    const rows = views.map(toLogged);
    const lastFile = latestFile(rows, await this.changes.newest(projectId, logType));
    const since = periodStart(period, lastFile, this.clock.now().toISOString());
    if (since === null) return { logType, period, lastFile, groups: [] };
    const groups = updatesSince({
      rows,
      changes: await this.changes.listSince(projectId, logType, since),
      since,
      settings: project.settings,
    });
    return { logType, period, lastFile, groups: pageGroups(groups, query) };
  }
}

/** GET /portfolio/updates: the same lists in numbers, one line per project that has the log; by project code. */
@Injectable()
export class GetPortfolioUpdates {
  constructor(
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(SUBMITTAL_CHANGE_STORE) private readonly changes: SubmittalChangeStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(visible: readonly string[], { logType, period }: PortfolioUpdatesQuery): Promise<PortfolioUpdates> {
    const since = periodStart(period, null, this.clock.now().toISOString()) ?? '';
    const changes = await this.changes.listSinceOf(visible, logType, since);
    // One project's rows at a time: counted, then dropped (never every project's rows at once).
    const counted = await this.loader.eachProject(visible, { retired: false, removed: true, logType }, ({ project, views }) => {
      if (views.length === 0) return null;
      const groups = updatesSince({ rows: views.map(toLogged), changes: changes.get(project.id) ?? [], since, settings: project.settings });
      return { projectId: project.id, code: project.code, name: project.name, ...countUpdates(groups) };
    });
    const projects = counted.filter((line): line is NonNullable<typeof line> => line !== null).sort((a, b) => a.code.localeCompare(b.code));
    return { logType, period, total: sumUpdates(projects), projects };
  }
}

/** GET /projects/{id}/data-checks: the mistakes of one log, and look-alike subcontractor names over every log. */
@Injectable()
export class GetDataChecks {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {}

  async execute(projectId: string, query: DataChecksQuery): Promise<DataChecks> {
    const { logType } = query;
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
      groups: pageGroups(groups, query),
      lookAlikes: lookAlikeSubcontractors(names, project.settings.subcontractorAliases),
    };
  }
}
