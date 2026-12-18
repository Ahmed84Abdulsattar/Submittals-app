import type {
  FilterOptions,
  PortfolioSubmittalQuery,
  Submittal,
  SubmittalPage,
} from '@innovo/contracts';
import type { IsoDate, LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { filterOptionsOf } from '../domain/filter-options';
import { registerPredicate } from '../domain/register';
import type { RowView } from '../domain/row-model';
import { sortViews } from '../domain/sort';
import { criteriaOf, sortOf } from './criteria';
import { pageWindow, slicePage } from './paging';
import { presentSubmittal } from './present-submittal';
import { RowViewLoader, type ReportData } from './row-view-loader';

/** GET /projects/{id}/filter-options?logType=: distinct effective values of one log's live rows (D40). */
@Injectable()
export class GetFilterOptions {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {}

  async execute(projectId: string, logType: LogType): Promise<FilterOptions> {
    const { views } = await this.loader.forProject(projectId, { retired: false, removed: false, logType });
    return filterOptionsOf(views);
  }

  /** GET /portfolio/filter-options?logType=: the same across the projects the caller may see, in one request. */
  async acrossProjects(visible: readonly string[], logType: LogType): Promise<FilterOptions> {
    const loaded = await this.loader.forProjects(visible, { retired: false, removed: false, logType });
    return filterOptionsOf(loaded.flatMap((l) => l.views));
  }
}

/**
 * GET /portfolio/submittals: the register across the projects the caller may see (`visibleProjectIds`, active projects),
 * narrowed by `projectIds`; ids the caller cannot see are ignored. Each row is evaluated with its own project's settings.
 */
@Injectable()
export class ListPortfolioSubmittals {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {}

  async execute(visible: readonly string[], query: PortfolioSubmittalQuery): Promise<SubmittalPage> {
    const wanted = query.projectIds ?? [];
    const ids = visible.filter((id) => wanted.length === 0 || wanted.includes(id));
    const predicate = registerPredicate(criteriaOf(query));
    const scope = { retired: query.includeRetired === true, removed: query.includeRemoved === true, logType: query.logType };
    const loaded = await this.loader.forProjects(ids, scope);
    const byId = new Map(loaded.map((l) => [l.project.id, l] as const));
    const views: RowView[] = loaded.flatMap((l) => l.views.filter(predicate));
    const page = slicePage(sortViews(views, sortOf(query)), pageWindow(query));
    const items = page.items.flatMap((v): Submittal[] => {
      const own = byId.get(v.stored.projectId);
      return own === undefined ? [] : [presentSubmittal(v, own.project.settings, own.revisions)];
    });
    return { ...page, items };
  }
}

/** What `reporting` reads (month-end snapshots, KPIs): rows as stored plus corrections, and presented latest rows. */
export abstract class SubmittalReports {
  /** Every non-removed row of the project (retired legacy rows with `retired: true`), STORED Excel values, plus every correction. */
  abstract loadProjectRows(
    projectId: string,
    /** Only this log type (D52); revision states are per log type, so its rows are evaluated the same. */
    logType?: LogType,
  ): Promise<ReportData>;
  /** `loadProjectRows` of many projects in batched reads (P1: the portfolio reads 40+ projects at once). */
  abstract loadProjectsRows(projectIds: readonly string[], logType?: LogType): Promise<ReadonlyMap<string, ReportData>>;
  /** The latest (L) rows of one log type as the log stood at the end of `asOf`, corrections applied; ordered by Ref. then Rev. */
  abstract presentLatestRows(projectId: string, logType: LogType, asOf: IsoDate): Promise<readonly Submittal[]>;
}

@Injectable()
export class SubmittalReportsService extends SubmittalReports {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {
    super();
  }

  async loadProjectRows(projectId: string, logType?: LogType): Promise<ReportData> {
    return (await this.loadProjectsRows([projectId], logType)).get(projectId) ?? { rows: [], corrections: [] };
  }

  loadProjectsRows(projectIds: readonly string[], logType?: LogType): Promise<ReadonlyMap<string, ReportData>> {
    return this.loader.reportData(projectIds, logType);
  }

  async presentLatestRows(projectId: string, logType: LogType, asOf: IsoDate): Promise<readonly Submittal[]> {
    const { project, views, revisions } = await this.loader.forProjectAsAt(projectId, logType, asOf);
    const latest = views.filter((v) => v.ev.revisionState === 'L');
    return sortViews(latest, undefined).map((v) => presentSubmittal(v, project.settings, revisions));
  }
}
