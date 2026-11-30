import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, MAX_LONG_TEXT, listOf, pageOf } from './common';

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

export const SubmittalCommentPageSchema = pageOf(SubmittalCommentSchema);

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
export type Attachment = z.infer<typeof AttachmentSchema>;
export type AttachmentList = z.infer<typeof AttachmentListSchema>;
