import type { FilterOptions, PortfolioSubmittalQuery, Submittal, SubmittalPage } from '@innovo/contracts';
import type { IsoDate, KpiDigest, LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { pageOf, pageWindow } from '../../../platform/paging';
import { mergeOptionValues } from '../domain/filter-options';
import { registerQueryOf } from '../domain/register-query';
import { sortViews } from '../domain/sort';
import { criteriaOf, sortOf } from './criteria';
import { KpiDigests } from './kpi-digests';
import type { RowRead } from './ports';
import {
  REGISTER_INDEX_READER,
  REGISTER_INDEX_STORE,
  type RegisterIndexReader,
  type RegisterIndexStore,
} from './register-index.port';
import { RegisterPages } from './register-pages';
import { presentSubmittal } from './present-submittal';
import { RowViewLoader, type ReportData } from './row-view-loader';

/**
 * GET /projects/{id}/filter-options?logType=: distinct effective values of one log's live rows (D40), as the log's
 * register index keeps them (ADR-0029 B6: the same path as the portfolio with one project).
 */
@Injectable()
export class GetFilterOptions {
  constructor(
    @Inject(RegisterPages) private readonly pages: RegisterPages,
    @Inject(REGISTER_INDEX_STORE) private readonly index: RegisterIndexStore,
  ) {}

  execute(projectId: string, logType: LogType): Promise<FilterOptions> {
    return this.acrossProjects([projectId], logType);
  }

  /**
   * GET /portfolio/filter-options?logType=: the same across the projects the caller may see, in one request: the option
   * values each log's index keeps, merged in the order of the projects (ADR-0029 section 5).
   */
  async acrossProjects(visible: readonly string[], logType: LogType): Promise<FilterOptions> {
    const projects = await this.pages.ready(visible, logType);
    const values = await this.index.filterValuesOf(projects.ids, logType);
    return mergeOptionValues(projects.ids.flatMap((id) => values.get(id) ?? []));
  }
}

/**
 * GET /portfolio/submittals: the register across the projects the caller may see (`visibleProjectIds`, active projects),
 * narrowed by `projectIds`; ids the caller cannot see are ignored. Filtered, sorted, counted and paged in SQL over the
 * register index; the page's rows are evaluated with their own project's settings (ADR-0029).
 */
@Injectable()
export class ListPortfolioSubmittals {
  constructor(
    @Inject(RegisterPages) private readonly pages: RegisterPages,
    @Inject(REGISTER_INDEX_READER) private readonly index: RegisterIndexReader,
  ) {}

  async execute(visible: readonly string[], query: PortfolioSubmittalQuery): Promise<SubmittalPage> {
    const wanted = query.projectIds ?? [];
    const projects = await this.pages.ready(visible.filter((id) => wanted.length === 0 || wanted.includes(id)), query.logType);
    const window = pageWindow(query);
    const scope = { projectIds: projects.ids, logType: query.logType };
    const { total, ids } = await this.index.page(scope, registerQueryOf(criteriaOf(query), sortOf(query)), window);
    const items = await this.pages.present(ids, projects);
    return pageOf(items.map((r) => r.submittal), total, window);
  }
}

/**
 * What `reporting` reads (month-end snapshots, KPIs): rows as stored plus corrections, presented latest rows, and the
 * stored KPI digest per log (ADR-0030).
 */
export abstract class SubmittalReports {
  /** Every non-removed row of the project (retired legacy rows with `retired: true`), STORED Excel values, plus every correction. */
  abstract loadProjectRows(
    projectId: string,
    /** Only this log type (D52); revision states are per log type, so its rows are evaluated the same. */
    logType?: LogType,
    /** `fresh`: as the caller's open transaction sees them, never from the log cache (a month close). */
    read?: RowRead,
  ): Promise<ReportData>;
  /** `loadProjectRows` of many projects in batched reads (P1: the portfolio reads 40+ projects at once). */
  abstract loadProjectsRows(projectIds: readonly string[], logType?: LogType): Promise<ReadonlyMap<string, ReportData>>;
  /** The latest (L) rows of one log type as the log stood at the end of `asOf`, corrections applied; ordered by Ref. then Rev. */
  abstract presentLatestRows(projectId: string, logType: LogType, asOf: IsoDate, read?: RowRead): Promise<readonly Submittal[]>;
  /**
   * ADR-0030 section 3: the KPI digest of one log type of each project (live rows, corrections applied, no filter, today),
   * after the register guard; in the order of `projectIds`, each once. RegisterIndexBusy past the guard's budget.
   */
  abstract kpiDigests(projectIds: readonly string[], logType: LogType): Promise<ReadonlyMap<string, KpiDigest>>;
}

@Injectable()
export class SubmittalReportsService extends SubmittalReports {
  constructor(
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
    @Inject(KpiDigests) private readonly digests: KpiDigests,
  ) {
    super();
  }

  async loadProjectRows(projectId: string, logType?: LogType, read: RowRead = 'cached'): Promise<ReportData> {
    if (read === 'fresh') return this.loader.freshReportData(projectId, logType);
    return (await this.loadProjectsRows([projectId], logType)).get(projectId) ?? { rows: [], corrections: [] };
  }

  loadProjectsRows(projectIds: readonly string[], logType?: LogType): Promise<ReadonlyMap<string, ReportData>> {
    return this.loader.reportData(projectIds, logType);
  }

  async presentLatestRows(projectId: string, logType: LogType, asOf: IsoDate, read: RowRead = 'cached'): Promise<readonly Submittal[]> {
    const { project, views, revisions } = await this.loader.forProjectAsAt(projectId, logType, asOf, read);
    const latest = views.filter((v) => v.ev.revisionState === 'L');
    return sortViews(latest, undefined).map((v) => presentSubmittal(v, project.settings, revisions));
  }

  kpiDigests(projectIds: readonly string[], logType: LogType): Promise<ReadonlyMap<string, KpiDigest>> {
    return this.digests.of(projectIds, logType);
  }
}
