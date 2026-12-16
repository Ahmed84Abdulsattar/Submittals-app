import {
  CreateIdeaCommentSchema,
  CreateIdeaSchema,
  IdeaCommentListSchema,
  IdeaCommentSchema,
  IdeaListQuerySchema,
  IdeaPageSchema,
  IdeaSchema,
  SetIdeaStatusSchema,
  UpdateIdeaSchema,
} from '../idea';
import type { Endpoint } from './types';

const TAG = 'Ideas';
const IDEA = '/ideas/{ideaId}';

/** Ideas board (ADR-0021): company-wide, no project in the path. */
export const IDEAS_ENDPOINTS: readonly Endpoint[] = [
  { method: 'get', path: '/ideas', tag: TAG, summary: 'Ideas (company-wide)', access: 'projects:read', query: IdeaListQuerySchema, response: IdeaPageSchema },
  { method: 'post', path: '/ideas', tag: TAG, summary: 'Post an idea', access: 'ideas:write', body: CreateIdeaSchema, response: IdeaSchema, status: 201 },
  { method: 'get', path: IDEA, tag: TAG, summary: 'One idea', access: 'projects:read', response: IdeaSchema },
  {
    method: 'patch',
    path: IDEA,
    tag: TAG,
    summary: 'Change an idea (its author, while it is New)',
    access: 'ideas:write',
    body: UpdateIdeaSchema,
    response: IdeaSchema,
  },
  {
    method: 'delete',
    path: IDEA,
    tag: TAG,
    summary: 'Delete an idea (its author while it is New, or an admin)',
    access: 'ideas:write',
    status: 204,
  },
  {
    method: 'put',
    path: `${IDEA}/status`,
    tag: TAG,
    summary: 'Set the status of an idea (admin)',
    access: 'ideas:review',
    body: SetIdeaStatusSchema,
    response: IdeaSchema,
  },
  { method: 'put', path: `${IDEA}/vote`, tag: TAG, summary: 'Vote for an idea (once per user)', access: 'ideas:write', response: IdeaSchema },
  { method: 'delete', path: `${IDEA}/vote`, tag: TAG, summary: 'Take back my vote', access: 'ideas:write', response: IdeaSchema },
  { method: 'get', path: `${IDEA}/comments`, tag: TAG, summary: 'Comments on an idea, oldest first', access: 'projects:read', response: IdeaCommentListSchema },
  {
    method: 'post',
    path: `${IDEA}/comments`,
    tag: TAG,
    summary: 'Comment on an idea',
    access: 'ideas:write',
    body: CreateIdeaCommentSchema,
    response: IdeaCommentSchema,
    status: 201,
  },
  {
    method: 'delete',
    path: `${IDEA}/comments/{commentId}`,
    tag: TAG,
    summary: 'Delete a comment (its author or an admin)',
    access: 'ideas:write',
    status: 204,
  },
];
