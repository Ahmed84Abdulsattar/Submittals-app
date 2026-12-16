import type { CreateIdea, Idea, IdeaComment, IdeaListQuery, IdeaStatus, UpdateIdea } from '@innovo/contracts';

/** Filters and order of GET /ideas (ADR-0021: company-wide, no project). */
export type IdeaQuery = Pick<IdeaListQuery, 'q' | 'status' | 'sort'>;

/** An idea as stored, seen by one user (`votedByMe`); what that user may do with it is added by the use case. */
export type IdeaRecord = Omit<Idea, 'canEdit' | 'canDelete'>;
export type IdeaCommentRecord = Omit<IdeaComment, 'canDelete'>;

export interface IdeaRepository {
  /** Most votes first unless `sort` says otherwise; ties: newest, then id. Paged in the database. */
  list(
    query: IdeaQuery,
    viewerId: string,
    window: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: readonly IdeaRecord[]; readonly total: number }>;
  find(ideaId: string, viewerId: string): Promise<IdeaRecord | null>;
  /** As `find`, and keeps other writers of this idea out until the unit of work ends. */
  findForChange(ideaId: string, viewerId: string): Promise<IdeaRecord | null>;
  /** Stored as NEW. Returns the id of the new idea. */
  create(input: CreateIdea, authorId: string): Promise<string>;
  updateText(ideaId: string, patch: UpdateIdea): Promise<void>;
  setStatus(ideaId: string, status: IdeaStatus, note: string | null): Promise<void>;
  /** The comments and votes go with the idea. */
  remove(ideaId: string): Promise<void>;
  /** Idempotent: a second vote of the same user changes nothing. */
  addVote(ideaId: string, userId: string): Promise<void>;
  /** Idempotent: taking back a vote that is not there changes nothing. */
  removeVote(ideaId: string, userId: string): Promise<void>;
}
export const IDEA_REPOSITORY = Symbol('IDEA_REPOSITORY');

export interface IdeaCommentRepository {
  /** Every comment of the idea, oldest first. */
  listOf(ideaId: string): Promise<readonly IdeaCommentRecord[]>;
  /** Null when this idea has no such comment. */
  find(ideaId: string, commentId: string): Promise<IdeaCommentRecord | null>;
  create(ideaId: string, text: string, authorId: string): Promise<IdeaCommentRecord>;
  /** False when somebody else removed it first. */
  remove(commentId: string): Promise<boolean>;
}
export const IDEA_COMMENT_REPOSITORY = Symbol('IDEA_COMMENT_REPOSITORY');

/** The audited values of an idea or a comment (enough to rebuild a deleted or overwritten text). */
export type IdeaAuditFields = Readonly<Record<string, string | null>>;

/** One `audit_log` entry of the ideas board; company-wide, so no project. */
export interface IdeaAuditEntry {
  readonly actorId: string;
  readonly action: 'idea.created' | 'idea.updated' | 'idea.deleted' | 'idea.status_changed' | 'idea.comment_deleted';
  readonly entityType: 'idea' | 'idea_comment';
  readonly entityId: string;
  readonly before: IdeaAuditFields | null;
  readonly after: IdeaAuditFields | null;
}

export interface IdeaAuditTrail {
  record(entry: IdeaAuditEntry): Promise<void>;
}
export const IDEA_AUDIT = Symbol('IDEA_AUDIT');

/** Runs a write and its audit entry in one transaction. */
export interface IdeaUnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
export const IDEA_UNIT_OF_WORK = Symbol('IDEA_UNIT_OF_WORK');
