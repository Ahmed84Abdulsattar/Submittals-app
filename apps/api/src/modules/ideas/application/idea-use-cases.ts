import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type CreateIdea,
  type Idea,
  type IdeaPage,
  type SetIdeaStatus,
  type UpdateIdea,
} from '@innovo/contracts';
import { assertIdeaAction, ideaStatusNote, type IdeaActor } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import {
  IDEA_AUDIT,
  IDEA_REPOSITORY,
  IDEA_UNIT_OF_WORK,
  type IdeaAuditFields,
  type IdeaAuditTrail,
  type IdeaQuery,
  type IdeaRecord,
  type IdeaRepository,
  type IdeaUnitOfWork,
} from './ports';
import { requireIdea, requireIdeaForChange, stateOf, toIdea } from './views';

const TEXT_FIELDS = ['title', 'description', 'category'] as const;

/** The audited text of an idea: every field, or only the ones a patch names. */
function textFields(idea: IdeaRecord, only?: UpdateIdea): IdeaAuditFields {
  const keys = TEXT_FIELDS.filter((key) => only === undefined || only[key] !== undefined);
  return Object.fromEntries(keys.map((key) => [key, idea[key]]));
}

const statusFields = (idea: IdeaRecord): IdeaAuditFields => ({ status: idea.status, statusNote: idea.statusNote });

export interface ListIdeasInput extends IdeaQuery {
  readonly page?: number | undefined;
  readonly pageSize?: number | undefined;
}

/** GET /ideas: company-wide; title search, status filter, order (most votes first) and paging in the database. */
@Injectable()
export class ListIdeas {
  constructor(@Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository) {}

  async execute(input: ListIdeasInput, actor: IdeaActor): Promise<IdeaPage> {
    const { page: p, pageSize: s, ...filters } = input;
    const page = Math.max(1, p ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, s ?? DEFAULT_PAGE_SIZE));
    const { items, total } = await this.ideas.list(filters, actor.id, { skip: (page - 1) * pageSize, take: pageSize });
    return { items: items.map((i) => toIdea(i, actor)), page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }
}

/** GET /ideas/{ideaId}. */
@Injectable()
export class GetIdea {
  constructor(@Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository) {}

  async execute(ideaId: string, actor: IdeaActor): Promise<Idea> {
    return toIdea(await requireIdea(this.ideas, ideaId, actor), actor);
  }
}

/** POST /ideas: starts as NEW, the author is the signed-in user. Audited (`idea.created`). */
@Injectable()
export class PostIdea {
  constructor(
    @Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository,
    @Inject(IDEA_AUDIT) private readonly audit: IdeaAuditTrail,
    @Inject(IDEA_UNIT_OF_WORK) private readonly unitOfWork: IdeaUnitOfWork,
  ) {}

  execute(input: CreateIdea, actor: IdeaActor): Promise<Idea> {
    return this.unitOfWork.run(async () => {
      const id = await this.ideas.create(input, actor.id);
      const idea = await requireIdea(this.ideas, id, actor);
      await this.audit.record({
        actorId: actor.id,
        action: 'idea.created',
        entityType: 'idea',
        entityId: id,
        before: null,
        after: textFields(idea),
      });
      return toIdea(idea, actor);
    });
  }
}

/** PATCH /ideas/{ideaId}: the author, while the idea is NEW. Audited with the old and new text. */
@Injectable()
export class ChangeIdea {
  constructor(
    @Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository,
    @Inject(IDEA_AUDIT) private readonly audit: IdeaAuditTrail,
    @Inject(IDEA_UNIT_OF_WORK) private readonly unitOfWork: IdeaUnitOfWork,
  ) {}

  execute(ideaId: string, patch: UpdateIdea, actor: IdeaActor): Promise<Idea> {
    return this.unitOfWork.run(async () => {
      const before = await requireIdeaForChange(this.ideas, ideaId, actor);
      assertIdeaAction('edit', stateOf(before), actor);
      await this.ideas.updateText(ideaId, patch);
      const after = await requireIdea(this.ideas, ideaId, actor);
      await this.audit.record({
        actorId: actor.id,
        action: 'idea.updated',
        entityType: 'idea',
        entityId: ideaId,
        before: textFields(before, patch),
        after: textFields(after, patch),
      });
      return toIdea(after, actor);
    });
  }
}

/** PUT /ideas/{ideaId}/status (admin): any status, with an optional note shown on the idea. Audited. */
@Injectable()
export class ReviewIdea {
  constructor(
    @Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository,
    @Inject(IDEA_AUDIT) private readonly audit: IdeaAuditTrail,
    @Inject(IDEA_UNIT_OF_WORK) private readonly unitOfWork: IdeaUnitOfWork,
  ) {}

  execute(ideaId: string, input: SetIdeaStatus, actor: IdeaActor): Promise<Idea> {
    return this.unitOfWork.run(async () => {
      const before = await requireIdeaForChange(this.ideas, ideaId, actor);
      assertIdeaAction('review', stateOf(before), actor);
      await this.ideas.setStatus(ideaId, input.status, ideaStatusNote(input.note));
      const after = await requireIdea(this.ideas, ideaId, actor);
      await this.audit.record({
        actorId: actor.id,
        action: 'idea.status_changed',
        entityType: 'idea',
        entityId: ideaId,
        before: statusFields(before),
        after: statusFields(after),
      });
      return toIdea(after, actor);
    });
  }
}

/** DELETE /ideas/{ideaId}: the author while NEW, an admin at any time. Audited with the whole text and status. */
@Injectable()
export class DeleteIdea {
  constructor(
    @Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository,
    @Inject(IDEA_AUDIT) private readonly audit: IdeaAuditTrail,
    @Inject(IDEA_UNIT_OF_WORK) private readonly unitOfWork: IdeaUnitOfWork,
  ) {}

  execute(ideaId: string, actor: IdeaActor): Promise<void> {
    return this.unitOfWork.run(async () => {
      const before = await requireIdeaForChange(this.ideas, ideaId, actor);
      assertIdeaAction('delete', stateOf(before), actor);
      await this.ideas.remove(ideaId);
      await this.audit.record({
        actorId: actor.id,
        action: 'idea.deleted',
        entityType: 'idea',
        entityId: ideaId,
        before: { ...textFields(before), ...statusFields(before), authorId: before.author.id },
        after: null,
      });
    });
  }
}
