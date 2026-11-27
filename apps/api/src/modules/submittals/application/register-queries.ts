import type { RevisionHistory, Submittal, SubmittalFilters, SubmittalListQuery, SubmittalPage } from '@innovo/contracts';
import { refKeyOf } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { SubmittalNotFoundError } from '../domain/errors';
import { registerPredicate } from '../domain/register';
import { revisionCounter, revisionKeyOf } from '../domain/revision-count';
import type { RowView } from '../domain/row-model';
import { sortViews } from '../domain/sort';
import { criteriaOf, sortOf } from './criteria';
import { pageWindow, slicePage } from './paging';
import { ROW_REPOSITORY, type ProjectContext, type RowRepository } from './ports';
import { presentSubmittal } from './present-submittal';
import { RowViewLoader } from './row-view-loader';

/** The register's visible rows (filtered, sorted) with the project they belong to. */
export async function selectRegister(
  loader: RowViewLoader,
  projectId: string,
  filters: SubmittalFilters,
): Promise<{ project: ProjectContext; views: RowView[] }> {
  const { project, views } = await loader.forProject(projectId, {
    retired: filters.includeRetired === true,
    removed: filters.includeRemoved === true,
    logType: filters.logType,
  });
  const visible = views.filter(registerPredicate(criteriaOf(filters)));
  return { project, views: sortViews(visible, sortOf(filters)) };
}

/** GET /projects/{id}/submittals: latest rows by default; filters, sort and page as the contract says. */
@Injectable()
export class ListSubmittals {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {}

  async execute(projectId: string, query: SubmittalListQuery): Promise<SubmittalPage> {
    // D52: the revision counts are read while the register loads, not after it.
    const [{ project, views }, revisions] = await Promise.all([
      selectRegister(this.loader, projectId, query),
      this.loader.revisionCounts(projectId),
    ]);
    const page = slicePage(views, pageWindow(query));
    return { ...page, items: page.items.map((v) => presentSubmittal(v, project.settings, revisions)) };
  }
}

/** GET /projects/{id}/submittals/{submittalId}: any row of the project, whatever its state. */
@Injectable()
export class GetSubmittal {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
  ) {}

  async execute(projectId: string, submittalId: string): Promise<Submittal> {
    const row = await this.rows.findById(projectId, submittalId);
    if (row === null) throw new SubmittalNotFoundError(submittalId);
    const { project, views } = await this.loader.forRef(
      projectId,
      row.data.logType,
      row.data.submittalRef,
    );
    const view = views.find((v) => v.stored.id === submittalId);
    if (view === undefined) throw new SubmittalNotFoundError(submittalId);
    return presentSubmittal(view, project.settings, revisionCounter(views.map((v) => revisionKeyOf(v.stored))));
  }
}

/**
 * GET .../revisions: every revision of the same Ref. (L, S, X and retired legacy rows), oldest first. Rows soft-removed
 * from the file are not part of the history.
 */
@Injectable()
export class GetRevisionHistory {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(RowViewLoader) private readonly loader: RowViewLoader,
  ) {}

  async execute(projectId: string, submittalId: string): Promise<RevisionHistory> {
    const row = await this.rows.findById(projectId, submittalId);
    if (row === null) throw new SubmittalNotFoundError(submittalId);
    const { logType, submittalRef } = row.data;
    const { project, views } = await this.loader.forRef(projectId, logType, submittalRef);
    const same = views
      .filter((v) => v.stored.removedAt === null)
      .filter(
        (v) =>
          v.effective.row.logType === logType &&
          refKeyOf(v.effective.row.submittalRef) === refKeyOf(submittalRef),
      )
      .sort(
        (a, b) =>
          a.effective.row.rev - b.effective.row.rev ||
          a.stored.createdAt.localeCompare(b.stored.createdAt),
      );
    const revisions = revisionCounter(same.map((v) => revisionKeyOf(v.stored)));
    return { items: same.map((v) => presentSubmittal(v, project.settings, revisions)) };
  }
}
