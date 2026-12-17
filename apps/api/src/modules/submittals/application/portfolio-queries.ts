import type {
  FilterOptions,
  PortfolioSubmittalQuery,
  SubmittalPage,
} from '@innovo/contracts';
import type { LogType, ProjectSettings } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { filterOptionsOf } from '../domain/filter-options';
import { registerPredicate } from '../domain/register';
import type { RevisionCounter } from '../domain/revision-count';
import type { RowView } from '../domain/row-model';
import { sortViews } from '../domain/sort';
import { criteriaOf, sortOf } from './criteria';
import { pageWindow, slicePage } from './paging';
import { CORRECTION_REPOSITORY, ROW_REPOSITORY, type CorrectionRepository, type RowRepository } from './ports';
import { presentSubmittal } from './present-submittal';
import { RowViewLoader } from './row-view-loader';
import type { Submittal } from '@innovo/contracts';
import type { SubmittalRowData, Correction, IsoDate } from '@innovo/domain';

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
    // P1: every project's settings, rows and corrections in three batched reads (not three per project).
    const loaded = await this.loader.forProjects(ids, scope);
    const settingsOf = new Map(loaded.map((l) => [l.project.id, l.project.settings] as const));
    const views: RowView[] = loaded.flatMap((l) => l.views.filter(predicate));
    const page = slicePage(sortViews(views, sortOf(query)), pageWindow(query));
    const items = await this.present(page.items, settingsOf);
    return { ...page, items };
  }

  /** The page's rows as contracts; revision counts are read only for the projects on the page (D39). */
  private async present(views: readonly RowView[], settingsOf: ReadonlyMap<string, ProjectSettings>): Promise<Submittal[]> {
    const ids = [...new Set(views.map((v) => v.stored.projectId))];
    const counters: ReadonlyMap<string, RevisionCounter> = ids.length === 0 ? new Map() : await this.loader.revisionCountsOf(ids);
    return views.flatMap((v): Submittal[] => {
      const settings = settingsOf.get(v.stored.projectId);
      const revisions = counters.get(v.stored.projectId);
      return settings === undefined || revisions === undefined ? [] : [presentSubmittal(v, settings, revisions)];
    });
  }
}

/** What `reporting` reads (month-end snapshots, KPIs): rows as stored plus corrections, and presented latest rows. */
export abstract class SubmittalReports {
  /** Every non-removed row of the project (every log type, retired legacy rows with `retired: true`), STORED Excel values, plus every correction. */
  abstract loadProjectRows(
    projectId: string,
    /** Only this log type (D52); revision states are per log type, so its rows are evaluated the same. */
    logType?: LogType,
  ): Promise<{ rows: readonly (SubmittalRowData & { rowKey: string })[]; corrections: readonly Correction[] }>;
  /** `loadProjectRows` of many projects in two batched reads (P1: the portfolio reads 40+ projects at once). */
  abstract loadProjectsRows(
    projectIds: readonly string[],
    logType?: LogType,
  ): Promise<ReadonlyMap<string, { rows: readonly (SubmittalRowData & { rowKey: string })[]; corrections: readonly Correction[] }>>;
  /** The latest (L) rows of one log type as the log stood at the end of `asOf`, corrections applied; ordered by Ref. then Rev. */
  abstract presentLatestRows(projectId: string, logType: LogType, asOf: IsoDate): Promise<readonly Submittal[]>;
}

@Injectable()
export class SubmittalReportsService extends SubmittalReports {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
  ) {
    super();
  }

  async loadProjectRows(projectId: string, logType?: LogType) {
    const [stored, corrections] = await Promise.all([
      this.rows.loadProjectRows(projectId, { retired: true, removed: false, logType }),
      this.corrections.allOfProject(projectId),
    ]);
    return { rows: stored.map((r) => ({ ...r.data, rowKey: r.rowKey })), corrections };
  }

  async loadProjectsRows(projectIds: readonly string[], logType?: LogType) {
    const ids = [...new Set(projectIds)];
    const [stored, corrections] = await Promise.all([
      this.rows.loadProjectsRows(ids, { retired: true, removed: false, logType }),
      this.corrections.allOfProjects(ids),
    ]);
    const rows = new Map<string, (SubmittalRowData & { rowKey: string })[]>(ids.map((id) => [id, []]));
    for (const r of stored) rows.get(r.projectId)?.push({ ...r.data, rowKey: r.rowKey });
    return new Map(ids.map((id) => [id, { rows: rows.get(id) ?? [], corrections: corrections.get(id) ?? [] }] as const));
  }

  async presentLatestRows(projectId: string, logType: LogType, asOf: IsoDate): Promise<readonly Submittal[]> {
    const { project, views } = await this.loader.forProjectAsAt(projectId, { retired: false, removed: false, logType }, asOf);
    const latest = views.filter((v) => v.ev.revisionState === 'L');
    const revisions = await this.loader.revisionCounts(projectId);
    return sortViews(latest, undefined).map((v) => presentSubmittal(v, project.settings, revisions));
  }
}
