import {
  IdeaCommentListSchema,
  IdeaCommentSchema,
  IdeaPageSchema,
  IdeaSchema,
  ideaQueryToParams,
  type CreateIdea,
  type CreateIdeaComment,
  type Idea,
  type IdeaComment,
  type IdeaCommentList,
  type IdeaListQuery,
  type IdeaPage,
  type SetIdeaStatus,
  type UpdateIdea,
} from '@innovo/contracts';
import type { IdeasApi } from '../api-client';
import { FilesHttp } from './files-http';
import { enc } from './http-base';

const ideaPath = (ideaId: string): string => `/ideas/${enc(ideaId)}`;

/** The Ideas board (ADR-0021). */
export abstract class IdeasHttp extends FilesHttp implements IdeasApi {
  listIdeas(query: IdeaListQuery = {}): Promise<IdeaPage> {
    return this.transport.json('GET', '/ideas', IdeaPageSchema, { params: ideaQueryToParams(query) });
  }

  getIdea(ideaId: string): Promise<Idea> {
    return this.transport.json('GET', ideaPath(ideaId), IdeaSchema);
  }

  createIdea(input: CreateIdea): Promise<Idea> {
    return this.transport.json('POST', '/ideas', IdeaSchema, { json: input });
  }

  updateIdea(ideaId: string, input: UpdateIdea): Promise<Idea> {
    return this.transport.json('PATCH', ideaPath(ideaId), IdeaSchema, { json: input });
  }

  deleteIdea(ideaId: string): Promise<void> {
    return this.transport.empty('DELETE', ideaPath(ideaId));
  }

  setIdeaStatus(ideaId: string, input: SetIdeaStatus): Promise<Idea> {
    return this.transport.json('PUT', `${ideaPath(ideaId)}/status`, IdeaSchema, { json: input });
  }

  setIdeaVote(ideaId: string, voted: boolean): Promise<Idea> {
    return this.transport.json(voted ? 'PUT' : 'DELETE', `${ideaPath(ideaId)}/vote`, IdeaSchema);
  }

  listIdeaComments(ideaId: string): Promise<IdeaCommentList> {
    return this.transport.json('GET', `${ideaPath(ideaId)}/comments`, IdeaCommentListSchema);
  }

  addIdeaComment(ideaId: string, input: CreateIdeaComment): Promise<IdeaComment> {
    return this.transport.json('POST', `${ideaPath(ideaId)}/comments`, IdeaCommentSchema, { json: input });
  }

  deleteIdeaComment(ideaId: string, commentId: string): Promise<void> {
    return this.transport.empty('DELETE', `${ideaPath(ideaId)}/comments/${enc(commentId)}`);
  }
}
