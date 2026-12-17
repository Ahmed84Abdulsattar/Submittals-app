import type { Correction, LogType, ProjectSettings } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { ProjectNotFoundError } from '../domain/errors';
import { revisionCounter, type RevisionCounter } from '../domain/revision-count';
import type { RowView, StoredRow } from '../domain/row-model';
import { viewRows, viewRowsAsAt } from '../domain/row-views';
import {
  CORRECTION_REPOSITORY,
  PROJECT_SETTINGS_READER,
  ROW_REPOSITORY,
  type CorrectionRepository,
  type LoadScope,
  type ProjectContext,
  type ProjectSettingsReader,
  type RowRepository,
} from './ports';

export interface LoadedViews {
  readonly project: ProjectContext;
  readonly views: RowView[];
}

/** Loads rows with their corrections in effect and evaluates them for today (the report date of the business time zone). */
@Injectable()
export class RowViewLoader {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(PROJECT_SETTINGS_READER) private readonly projects: ProjectSettingsReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async project(projectId: string): Promise<ProjectContext> {
    const project = await this.projects.get(projectId);
    if (project === null) throw new ProjectNotFoundError(projectId);
    return project;
  }

  /** Whole project (all Refs complete), so revision states are right before any filter or page is applied. */
  async forProject(projectId: string, scope: LoadScope, today?: string): Promise<LoadedViews> {
    return this.load(projectId, scope, (...args) => viewRows(...args, today ?? this.clock.today()));
  }

  /** `forProject` as the log stood at the end of `day` (active rows only). */
  async forProjectAsAt(projectId: string, scope: LoadScope, day: string): Promise<LoadedViews> {
    return this.load(projectId, scope, (...args) => viewRowsAsAt(...args, day));
  }

  private async load(
    projectId: string,
    scope: LoadScope,
    view: (rows: readonly StoredRow[], corrections: readonly Correction[], settings: ProjectSettings) => RowView[],
  ): Promise<LoadedViews> {
    // D52: settings, rows and corrections are read side by side; an unknown project still answers ProjectNotFound first.
    const loads = Promise.all([this.rows.loadProjectRows(projectId, scope), this.corrections.inEffect(projectId)]);
    void loads.catch(() => undefined);
    const project = await this.project(projectId);
    const [rows, records] = await loads;
    return { project, views: view(rows, records.map((r) => r.correction), project.settings) };
  }

  /**
   * `forProject` of many projects (P1): settings, rows and corrections of ALL of them in three batched reads, not three
   * per project. In the order of `projectIds`; an unknown project answers ProjectNotFound, as `forProject` does.
   */
  async forProjects(projectIds: readonly string[], scope: LoadScope, today?: string): Promise<LoadedViews[]> {
    const ids = [...new Set(projectIds)];
    if (ids.length === 0) return [];
    const [projects, rows, records] = await Promise.all([
      this.projects.getMany(ids),
      this.rows.loadProjectsRows(ids, scope),
      this.corrections.inEffectOf(ids),
    ]);
    const byId = new Map(projects.map((p) => [p.id, p] as const));
    const rowsOf = groupedBy(rows, (r) => r.projectId);
    const correctionsOf = groupedBy(records, (r) => r.projectId);
    const reportDate = today ?? this.clock.today();
    return ids.map((id) => {
      const project = byId.get(id);
      if (project === undefined) throw new ProjectNotFoundError(id);
      const corrections = (correctionsOf.get(id) ?? []).map((r) => r.correction);
      return { project, views: viewRows(rowsOf.get(id) ?? [], corrections, project.settings, reportDate) };
    });
  }

  /** D39: revisions per Ref. of the whole project (live, retired; not removed), whatever scope the views were loaded with. */
  async revisionCounts(projectId: string): Promise<RevisionCounter> {
    return revisionCounter(await this.rows.loadRevisionKeys(projectId));
  }

  /** `revisionCounts` of many projects in one read (P1). */
  async revisionCountsOf(projectIds: readonly string[]): Promise<Map<string, RevisionCounter>> {
    const keys = await this.rows.loadRevisionKeysOf([...new Set(projectIds)]);
    return new Map([...keys].map(([id, k]) => [id, revisionCounter(k)] as const));
  }

  /** Every revision of one Ref. (any state). */
  async forRef(projectId: string, logType: LogType, submittalRef: string): Promise<LoadedViews> {
    const project = await this.project(projectId);
    const rows = await this.rows.loadRefRows(projectId, logType, submittalRef);
    const records = await this.corrections.inEffect(
      projectId,
      rows.map((r) => r.rowKey),
    );
    const views = viewRows(
      rows,
      records.map((r) => r.correction),
      project.settings,
      this.clock.today(),
    );
    return { project, views };
  }
}

/** Rows by a key, in their order. */
function groupedBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return groups;
}
