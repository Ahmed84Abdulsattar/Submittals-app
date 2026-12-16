import type {
  CreateIdea,
  CreateIdeaComment,
  Idea,
  IdeaComment,
  IdeaCommentList,
  IdeaListQuery,
  IdeaPage,
  SetIdeaStatus,
  UpdateIdea,
} from '@innovo/contracts';

/** The Ideas board: company-wide, never tied to a project (ADR-0021). */
export interface IdeasApi {
  /** Most votes first unless `sort` says otherwise. */
  listIdeas(query?: IdeaListQuery): Promise<IdeaPage>;
  getIdea(ideaId: string): Promise<Idea>;
  /** `ideas:write` (everyone except viewers): post, vote and comment. */
  createIdea(input: CreateIdea): Promise<Idea>;
  /** The author, while the idea is New (`canEdit`). */
  updateIdea(ideaId: string, input: UpdateIdea): Promise<Idea>;
  /** The author while New, or an admin (`canDelete`). */
  deleteIdea(ideaId: string): Promise<void>;
  /** Admin (`ideas:review`). */
  setIdeaStatus(ideaId: string, input: SetIdeaStatus): Promise<Idea>;
  /** One vote per user, on or off; repeating the same call changes nothing. */
  setIdeaVote(ideaId: string, voted: boolean): Promise<Idea>;
  /** Newest last. */
  listIdeaComments(ideaId: string): Promise<IdeaCommentList>;
  addIdeaComment(ideaId: string, input: CreateIdeaComment): Promise<IdeaComment>;
  deleteIdeaComment(ideaId: string, commentId: string): Promise<void>;
}
