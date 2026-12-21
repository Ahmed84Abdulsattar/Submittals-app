import type { Submittal } from '@innovo/contracts';
import type { LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { ProjectNotFoundError } from '../domain/errors';
import { revisionCounter, revisionKeyOf } from '../domain/revision-count';
import type { RowView, StoredRow } from '../domain/row-model';
import { viewRows } from '../domain/row-views';
import {
  CORRECTION_REPOSITORY,
  PROJECT_SETTINGS_READER,
  ROW_REPOSITORY,
  type CorrectionRepository,
  type ProjectContext,
  type ProjectSettingsReader,
  type RowRepository,
} from './ports';
import { REGISTER_INDEX_READER, type RegisterIndexReader } from './register-index.port';
import { RegisterFreshness } from './register-freshness';
import { presentSubmittal } from './present-submittal';

/** A presented row with the project it belongs to (the portfolio export names it). */
export interface PresentedRow {
  readonly projectId: string;
  readonly submittal: Submittal;
}

/** The projects of a register read, in the order asked, each once. */
export interface RegisterProjects {
  readonly ids: readonly string[];
  readonly byId: ReadonlyMap<string, ProjectContext>;
}

function groupByProject(rows: readonly StoredRow[]): Map<string, StoredRow[]> {
  const groups = new Map<string, StoredRow[]>();
  for (const row of rows) {
    const group = groups.get(row.projectId);
    if (group === undefined) groups.set(row.projectId, [row]);
    else group.push(row);
  }
  return groups;
}

/**
 * The register read over the register index (ADR-0029 section 4): projects and freshness first, then the page's ids from
 * SQL, then the rows of those ids presented by the domain as the whole log would present them. Revision state,
 * rejections and the revision count are per Ref., so each page row is evaluated with every row of its Ref.
 */
@Injectable()
export class RegisterPages {
  constructor(
    @Inject(REGISTER_INDEX_READER) private readonly index: RegisterIndexReader,
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(PROJECT_SETTINGS_READER) private readonly projects: ProjectSettingsReader,
    @Inject(RegisterFreshness) private readonly freshness: RegisterFreshness,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * The projects asked for (each once, in order) with their settings, the index of `logType` fresh for all of them. An
   * unknown project answers ProjectNotFound, as the in-memory register does.
   */
  async ready(projectIds: readonly string[], logType: LogType): Promise<RegisterProjects> {
    const ids = [...new Set(projectIds)];
    const found = ids.length === 0 ? [] : await this.projects.getMany(ids);
    const byId = new Map(found.map((p) => [p.id, p] as const));
    const unknown = ids.find((id) => !byId.has(id));
    if (unknown !== undefined) throw new ProjectNotFoundError(unknown);
    await this.freshness.ensure(found, logType);
    return { ids, byId };
  }

  /** The rows of `ids` presented in that order; a row gone since the ids were read is left out. */
  async present(ids: readonly string[], projects: RegisterProjects): Promise<PresentedRow[]> {
    if (ids.length === 0) return [];
    const stored = await this.rows.loadByIds(await this.index.refRowIds(ids));
    const corrections = await this.corrections.inEffectForRows(stored.map((r) => r.id));
    const today = this.clock.today();
    const views = new Map<string, { view: RowView; project: ProjectContext; count: ReturnType<typeof revisionCounter> }>();
    for (const [projectId, rows] of groupByProject(stored)) {
      const project = projects.byId.get(projectId);
      if (project === undefined) continue;
      const count = revisionCounter(rows.map(revisionKeyOf));
      for (const view of viewRows(rows, corrections.get(projectId) ?? [], project.settings, today))
        views.set(view.stored.id, { view, project, count });
    }
    return ids.flatMap((id) => {
      const found = views.get(id);
      return found === undefined
        ? []
        : [{ projectId: found.project.id, submittal: presentSubmittal(found.view, found.project.settings, found.count) }];
    });
  }
}
