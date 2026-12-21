import type { RevisionHistory, Submittal, SubmittalListQuery, SubmittalPage } from '@innovo/contracts';
import { refKeyOf } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { SubmittalNotFoundError } from '../domain/errors';
import { registerQueryOf } from '../domain/register-query';
import { revisionCounter, revisionKeyOf } from '../domain/revision-count';
import { criteriaOf, sortOf } from './criteria';
import { pageOf, pageWindow } from '../../../platform/paging';
import { ROW_REPOSITORY, type RowRepository } from './ports';
import { presentSubmittal } from './present-submittal';
import { REGISTER_INDEX_READER, type RegisterIndexReader } from './register-index.port';
import { RegisterPages } from './register-pages';
import { RowViewLoader } from './row-view-loader';

/**
 * GET /projects/{id}/submittals: latest rows by default; filters, sort and page as the contract says. The same path as
 * the portfolio register with one project (ADR-0029 B6): filtered, sorted, counted and paged in SQL over the register
 * index, the page's rows presented with their whole Ref.
 */
@Injectable()
export class ListSubmittals {
  constructor(
    @Inject(RegisterPages) private readonly pages: RegisterPages,
    @Inject(REGISTER_INDEX_READER) private readonly index: RegisterIndexReader,
  ) {}

  async execute(projectId: string, query: SubmittalListQuery): Promise<SubmittalPage> {
    const projects = await this.pages.ready([projectId], query.logType);
    const window = pageWindow(query);
    const scope = { projectIds: projects.ids, logType: query.logType };
    const { total, ids } = await this.index.page(scope, registerQueryOf(criteriaOf(query), sortOf(query)), window);
    const items = await this.pages.present(ids, projects);
    return pageOf(items.map((r) => r.submittal), total, window);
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
