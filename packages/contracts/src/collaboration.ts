import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, MAX_LONG_TEXT, PageParamsSchema, listOf, pageOf } from './common';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';

/**
 * App-only comments and attachments on a row. Always allowed (also with ALLOW_LOG_EDITS=false). They hang off the
 * stable row identity (project, logType, submittalRef, rev), so they survive a re-sync.
 */

const UserRefSchema = z.object({ id: IdSchema, name: z.string() });

export const SubmittalCommentSchema = z.object({
  id: IdSchema,
  submittalId: IdSchema,
  author: UserRefSchema,
  body: z.string().min(1).max(MAX_LONG_TEXT),
  createdAt: IsoDateTimeSchema,
});

export const CreateCommentSchema = z.strictObject({
  body: z.string().trim().min(1).max(MAX_LONG_TEXT),
});

/**
 * One page of a row's comments. Pages count back from the newest: page 1 holds the latest `pageSize` comments, page 2 the
 * ones before them, and so on. Inside a page the comments run oldest to newest (reading order), so the pages put one above
 * the other, highest page first, give the whole thread. `total` is the number of comments on the row.
 */
export const SubmittalCommentPageSchema = pageOf(SubmittalCommentSchema);

/** GET .../comments: `page` (default 1 = the latest comments) and `pageSize` (default 50, at most 200). */
export const CommentListQuerySchema = z.strictObject({ ...PageParamsSchema.shape });

const COMMENT_SHAPE: QueryShape = { listKeys: [], numberKeys: ['page', 'pageSize'], sortKey: '' };

export const commentQueryToParams = (q: CommentListQuery) => queryToParams(q, COMMENT_SHAPE);
export const commentQueryFromParams = (p: URLSearchParams) => queryFromParams(p, COMMENT_SHAPE, CommentListQuerySchema);

/** 50 MB, the same as an uploaded log (`UPLOAD_MAX_MB`): drawing PDFs are often larger than 10 MB (R-OPS2, 26 Nov). */
export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

export const AttachmentSchema = z.object({
  id: IdSchema,
  submittalId: IdSchema,
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().min(0).max(MAX_ATTACHMENT_BYTES),
  uploadedBy: UserRefSchema,
  createdAt: IsoDateTimeSchema,
  /** Relative API path that serves the file. */
  downloadUrl: z.string(),
});

export const AttachmentListSchema = listOf(AttachmentSchema);

export type SubmittalComment = z.infer<typeof SubmittalCommentSchema>;
export type CreateComment = z.infer<typeof CreateCommentSchema>;
export type SubmittalCommentPage = z.infer<typeof SubmittalCommentPageSchema>;
export type CommentListQuery = z.infer<typeof CommentListQuerySchema>;
export type Attachment = z.infer<typeof AttachmentSchema>;
export type AttachmentList = z.infer<typeof AttachmentListSchema>;
