import { z } from 'zod';
import {
  IdSchema,
  IsoDateTimeSchema,
  PageParamsSchema,
  ShortTextSchema,
  SortDirectionSchema,
  listOf,
  pageOf,
} from './common';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';

/**
 * Ideas board (ADR-0021): company-wide, no project. Every signed-in user with `projects:read` reads; anyone with
 * `ideas:write` (everyone except viewers) posts, comments and votes; only `ideas:review` (admins) sets the status.
 * The author, the counts and the caller's own flags (`votedByMe`, `canEdit`, `canDelete`) are set by the server, so the
 * UI never re-derives who may do what.
 */

export const IDEA_STATUSES = ['NEW', 'UNDER_REVIEW', 'ACCEPTED', 'DONE', 'REJECTED'] as const;
export const IdeaStatusSchema = z.enum(IDEA_STATUSES);
export type IdeaStatus = z.infer<typeof IdeaStatusSchema>;

/** Display words of the status (ADR-0004: English only). */
export const IDEA_STATUS_LABELS: Readonly<Record<IdeaStatus, string>> = {
  NEW: 'New',
  UNDER_REVIEW: 'Under review',
  ACCEPTED: 'Accepted',
  DONE: 'Done',
  REJECTED: 'Rejected',
};

export const MAX_IDEA_TEXT = 4000;
export const MAX_IDEA_CATEGORY = 60;
export const MAX_IDEA_COMMENT = 2000;
export const MAX_IDEA_STATUS_NOTE = 1000;

const IdeaTitleSchema = ShortTextSchema.trim().min(1);
const IdeaTextSchema = z.string().trim().min(1).max(MAX_IDEA_TEXT);
/** Optional free short text; blank is sent as null. */
const IdeaCategorySchema = z.string().trim().min(1).max(MAX_IDEA_CATEGORY).nullable();
const PersonRefSchema = z.object({ id: IdSchema, name: z.string() });

export const IdeaSchema = z.object({
  id: IdSchema,
  title: IdeaTitleSchema,
  description: IdeaTextSchema,
  category: IdeaCategorySchema,
  status: IdeaStatusSchema,
  /** The reviewer's note on the last status change, shown on the idea. */
  statusNote: z.string().nullable(),
  author: PersonRefSchema,
  voteCount: z.number().int().min(0),
  commentCount: z.number().int().min(0),
  /** The caller has voted for this idea. */
  votedByMe: z.boolean(),
  /** The caller may change the text: the author, while the idea is NEW. */
  canEdit: z.boolean(),
  /** The caller may delete it: the author while NEW, or a reviewer (admin) at any time. */
  canDelete: z.boolean(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});

/** POST /ideas: starts as NEW, the author is the caller. */
export const CreateIdeaSchema = z.strictObject({
  title: IdeaTitleSchema,
  description: IdeaTextSchema,
  category: IdeaCategorySchema.optional(),
});

/** PATCH /ideas/{ideaId} (the author, while NEW): only the fields sent change. */
export const UpdateIdeaSchema = CreateIdeaSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'Send at least one field to change',
);

/** PUT /ideas/{ideaId}/status (`ideas:review`): the new status and an optional note shown on the idea. */
export const SetIdeaStatusSchema = z.strictObject({
  status: IdeaStatusSchema,
  note: z.string().trim().max(MAX_IDEA_STATUS_NOTE).nullable().optional(),
});

export const IdeaCommentSchema = z.object({
  id: IdSchema,
  ideaId: IdSchema,
  text: z.string().min(1).max(MAX_IDEA_COMMENT),
  author: PersonRefSchema,
  /** The caller may delete it: its author or a reviewer (admin). */
  canDelete: z.boolean(),
  createdAt: IsoDateTimeSchema,
});

/** POST /ideas/{ideaId}/comments. */
export const CreateIdeaCommentSchema = z.strictObject({
  text: z.string().trim().min(1).max(MAX_IDEA_COMMENT),
});

/** GET /ideas/{ideaId}/comments: every comment of the idea, oldest first (newest last). */
export const IdeaCommentListSchema = listOf(IdeaCommentSchema);

export const IDEA_SORT_FIELDS = ['votes', 'createdAt'] as const;

/** GET /ideas: default order is most votes first (`-votes`), then newest. */
export const IdeaListQuerySchema = z.strictObject({
  /** Case-insensitive substring of the title. */
  q: z.string().max(200).optional(),
  status: z.array(IdeaStatusSchema).max(IDEA_STATUSES.length).optional(),
  sort: z.object({ field: z.enum(IDEA_SORT_FIELDS), direction: SortDirectionSchema }).optional(),
  ...PageParamsSchema.shape,
});

export const IdeaPageSchema = pageOf(IdeaSchema);

export const IDEA_QUERY_SHAPE: QueryShape = {
  listKeys: ['status'],
  numberKeys: ['page', 'pageSize'],
  sortKey: 'sort',
};

export function ideaQueryToParams(query: IdeaListQuery): URLSearchParams {
  return queryToParams(query, IDEA_QUERY_SHAPE);
}

export function ideaQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, IDEA_QUERY_SHAPE, IdeaListQuerySchema);
}

export type Idea = z.infer<typeof IdeaSchema>;
export type CreateIdea = z.infer<typeof CreateIdeaSchema>;
export type UpdateIdea = z.infer<typeof UpdateIdeaSchema>;
export type SetIdeaStatus = z.infer<typeof SetIdeaStatusSchema>;
export type IdeaComment = z.infer<typeof IdeaCommentSchema>;
export type CreateIdeaComment = z.infer<typeof CreateIdeaCommentSchema>;
export type IdeaCommentList = z.infer<typeof IdeaCommentListSchema>;
export type IdeaListQuery = z.infer<typeof IdeaListQuerySchema>;
export type IdeaPage = z.infer<typeof IdeaPageSchema>;
