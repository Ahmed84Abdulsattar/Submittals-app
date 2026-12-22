import type {
  CreateComment,
  PageParams,
  SubmittalComment,
  SubmittalCommentPage,
} from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { SubmittalNotFoundError } from '../domain/errors';
import { pageOf, pageWindow } from '../../../platform/paging';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import {
  COMMENT_REPOSITORY,
  ROW_REPOSITORY,
  type CommentRecord,
  type CommentRepository,
  type RowRepository,
} from './ports';

const present = (record: CommentRecord): SubmittalComment => ({
  id: record.id,
  submittalId: record.submittalId,
  author: { id: record.author.id, name: record.author.name },
  body: record.body,
  createdAt: record.createdAt.toISOString(),
});

/**
 * GET .../comments: one page read by the database, counted back from the newest (page 1 = the latest comments, so a
 * comment just posted always shows; higher pages are older). Inside a page: oldest to newest. `total` counts the thread.
 * App-only data: always readable and writable (also with ALLOW_LOG_EDITS=false).
 */
@Injectable()
export class ListComments {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(COMMENT_REPOSITORY) private readonly comments: CommentRepository,
  ) {}

  async execute(projectId: string, submittalId: string, page: PageParams = {}): Promise<SubmittalCommentPage> {
    if ((await this.rows.findById(projectId, submittalId)) === null)
      throw new SubmittalNotFoundError(submittalId);
    const window = pageWindow(page);
    const { items, total } = await this.comments.list(projectId, submittalId, window);
    return pageOf(items.map(present), total, window);
  }
}

/** POST .../comments: the author comes from the session, never from the body. Audited (`comment.created`). */
@Injectable()
export class AddComment {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(COMMENT_REPOSITORY) private readonly comments: CommentRepository,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    projectId: string,
    submittalId: string,
    authorId: string,
    body: CreateComment,
  ): Promise<SubmittalComment> {
    if ((await this.rows.findById(projectId, submittalId)) === null)
      throw new SubmittalNotFoundError(submittalId);
    const record = await this.unitOfWork.run(async () => {
      const inserted = await this.comments.insert({ projectId, submittalId, authorId, body: body.body });
      await this.audit.append([
        { projectId, actorId: authorId, action: 'comment.created', entityType: 'comment', entityId: inserted.id, before: null, after: { submittalId }, reason: null },
      ]);
      return inserted;
    });
    return present(record);
  }
}
