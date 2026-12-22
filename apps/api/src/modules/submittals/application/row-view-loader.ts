import type { Correction, IsoDate, LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { ProjectNotFoundError } from '../domain/errors';
import { isInScope, type EvaluatedLog, type ReportRow } from '../domain/evaluated-log';
import type { RevisionCounter } from '../domain/revision-count';
import type { RowView } from '../domain/row-model';
import { viewRows, viewRowsAsAt } from '../domain/row-views';
import { EvaluatedLogs } from './evaluated-logs';
import {
  CORRECTION_REPOSITORY,
  PROJECT_SETTINGS_READER,
  ROW_REPOSITORY,
  type CorrectionRepository,
  type LoadScope,
  type LogVersions,
  type ProjectContext,
  type ProjectSettingsReader,
  type RowRead,
  type RowRepository,
} from './ports';

export interface LoadedViews {
  readonly project: ProjectContext;
  readonly views: readonly RowView[];
  /** D39: revisions per Ref. of the whole log, whatever scope the views were loaded with. */
  readonly revisions: RevisionCounter;
}

/** Rows evaluated as the open transaction sees them, with what they were evaluated for. */
export interface FreshLog {
  readonly project: ProjectContext;
  readonly today: IsoDate;
  readonly views: readonly RowView[];
}

/** What `reporting` reads of a project: the Excel values and every correction. */
export interface ReportData {
  readonly rows: readonly ReportRow[];
  readonly corrections: readonly Correction[];
}

/** The rows of the logs that are in `scope` (retired / removed ones only when asked). */
export const viewsOf = (logs: readonly EvaluatedLog[], scope: LoadScope): RowView[] =>
  logs.flatMap((log) => log.views.filter((v) => isInScope(v.stored, scope)));

/** D39: the revision count of a row's Ref. in its own log. */
export const revisionsOf = (logs: readonly EvaluatedLog[]): RevisionCounter => (row) =>
  logs.find((log) => log.logType === row.logType)?.revisions(row) ?? 1;

/** Rows with their corrections in effect, evaluated for today (the report date of the business time zone). */
@Injectable()
export class RowViewLoader {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(PROJECT_SETTINGS_READER) private readonly projects: ProjectSettingsReader,
    @Inject(EvaluatedLogs) private readonly logs: EvaluatedLogs,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async project(projectId: string): Promise<ProjectContext> {
    const project = await this.projects.get(projectId);
    if (project === null) throw new ProjectNotFoundError(projectId);
    return project;
  }

  /** Whole logs (all Refs complete), so revision states are right before any filter or page is applied. */
  async forProject(projectId: string, scope: LoadScope): Promise<LoadedViews> {
    const { project, logs } = await this.logsOf(projectId, scope.logType);
    return { project, views: viewsOf(logs, scope), revisions: revisionsOf(logs) };
  }

  /** The live rows of one log as it stood at the end of `day`; `fresh`: as the open transaction sees them (a month close). */
  async forProjectAsAt(projectId: string, logType: LogType, day: string, read: RowRead = 'cached'): Promise<LoadedViews> {
    const { project, logs } = await this.logsOf(projectId, logType, read);
    const views = logs.flatMap((log) =>
      viewRowsAsAt(log.views.map((v) => v.stored), log.corrections, project.settings, day),
    );
    return { project, views, revisions: revisionsOf(logs) };
  }

  /**
   * `forProject` of many projects, one project at a time: the settings and log versions in one batched read (an unknown
   * project answers ProjectNotFound), then each project's logs are loaded (cache first), handed to `visit` and dropped
   * before the next, so a portfolio answer never holds the rows of every project at once (the memory shape ADR-0029 /
   * ADR-0030 removed). In the order of `projectIds`.
   */
  async eachProject<T>(projectIds: readonly string[], scope: LoadScope, visit: (loaded: LoadedViews) => T): Promise<T[]> {
    const { versions, projects } = await this.contextsOf(projectIds);
    const results: T[] = [];
    for (const project of projects) {
      const logs = (await this.logs.of([project], versions, scope.logType)).get(project.id) ?? [];
      results.push(visit({ project, views: viewsOf(logs, scope), revisions: revisionsOf(logs) }));
    }
    return results;
  }

  /** The projects of `projectIds` in that order, with their log versions; an unknown project answers ProjectNotFound. */
  private async contextsOf(projectIds: readonly string[]): Promise<{ versions: LogVersions; projects: ProjectContext[] }> {
    const ids = [...new Set(projectIds)];
    if (ids.length === 0) return { versions: new Map(), projects: [] };
    const [versions, found] = await Promise.all([this.logs.versionsOf(ids), this.projects.getMany(ids)]);
    const byId = new Map(found.map((p) => [p.id, p] as const));
    const unknown = ids.find((id) => !byId.has(id));
    if (unknown !== undefined) throw new ProjectNotFoundError(unknown);
    return { versions, projects: ids.flatMap((id) => byId.get(id) ?? []) };
  }

  /** The rows and corrections of projects as `reporting` reads them; a project that does not exist has none. */
  async reportData(projectIds: readonly string[], logType?: LogType): Promise<ReadonlyMap<string, ReportData>> {
    const ids = [...new Set(projectIds)];
    if (ids.length === 0) return new Map();
    const [versions, projects] = await Promise.all([this.logs.versionsOf(ids), this.projects.getMany(ids)]);
    const logsOf = await this.logs.of(projects, versions, logType);
    return new Map(
      ids.map((id) => {
        const logs = logsOf.get(id) ?? [];
        return [id, { rows: logs.flatMap((l) => l.reportRows()), corrections: logs.flatMap((l) => l.corrections) }] as const;
      }),
    );
  }

  /**
   * `reportData` of one project as the open transaction sees it, never from the cache nor kept: what a month close freezes
   * (its snapshot may be older than what the cache holds). A project that does not exist has none.
   */
  async freshReportData(projectId: string, logType?: LogType): Promise<ReportData> {
    const [project] = await this.projects.getMany([projectId]);
    const logs = project === undefined ? [] : await this.logs.fresh(project, logType);
    return { rows: logs.flatMap((l) => l.reportRows()), corrections: logs.flatMap((l) => l.corrections) };
  }

  /** Every row (live, retired, removed) as the open transaction sees it, never from the cache: what a sync compares. */
  async fresh(projectId: string, logType?: LogType): Promise<readonly RowView[]> {
    return (await this.freshLog(projectId, logType)).views;
  }

  /** `fresh`, with the settings and the business day the rows were evaluated for (what the register index stamps). */
  async freshLog(projectId: string, logType?: LogType): Promise<FreshLog> {
    const project = await this.project(projectId);
    const today = this.clock.today();
    const logs = await this.logs.fresh(project, logType, today);
    return { project, today, views: logs.flatMap((log) => log.views) };
  }

  /** Every revision of one Ref. (any state). */
  async forRef(projectId: string, logType: LogType, submittalRef: string): Promise<Omit<LoadedViews, 'revisions'>> {
    const project = await this.project(projectId);
    const rows = await this.rows.loadRefRows(projectId, logType, submittalRef);
    const records = await this.corrections.inEffect(projectId, rows.map((r) => r.rowKey));
    const views = viewRows(rows, records.map((r) => r.correction), project.settings, this.clock.today());
    return { project, views };
  }

  private async logsOf(projectId: string, logType?: LogType, read: RowRead = 'cached') {
    if (read === 'fresh') {
      const project = await this.project(projectId);
      return { project, logs: await this.logs.fresh(project, logType) };
    }
    const [versions, project] = await Promise.all([this.logs.versionsOf([projectId]), this.project(projectId)]);
    return { project, logs: (await this.logs.of([project], versions, logType)).get(projectId) ?? [] };
  }
}
