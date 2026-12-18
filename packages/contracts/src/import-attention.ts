import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema } from './common';
import { LogTypeSchema } from './enums';
import { FileProjectSchema, FileSummarySchema } from './files';

/** The file in use of a log that is no longer in its SharePoint folder, and when the app noticed. */
export const MissingFileSchema = z.object({
  id: IdSchema,
  fileName: z.string(),
  project: FileProjectSchema,
  logType: LogTypeSchema,
  missingSince: IsoDateTimeSchema,
});

/** A SharePoint file that was refused and names no project (blank or example Project Code, or not a log at all). */
export const UnmatchedFileSchema = z.object({
  id: IdSchema,
  fileName: z.string(),
  /** Folder and name in SharePoint. */
  path: z.string(),
  logType: LogTypeSchema,
  reason: z.string(),
  uploadedAt: IsoDateTimeSchema,
});

/** GET /imports/attention. */
export const ImportAttentionSchema = z.object({
  /** SharePoint syncs waiting for Confirm / Reject. */
  waitingSyncs: z.number().int().min(0),
  /** The waiting files, newest first (at most 5). */
  waitingFiles: z.array(FileSummarySchema).max(5),
  /** Rows PENDING across every project. */
  rowsToReview: z.number().int().min(0),
  /** The last 5 files, newest first. */
  recentFiles: z.array(FileSummarySchema).max(5),
  /**
   * Failed syncs (D62, shown in the app instead of an e-mail): logs whose newest file could not be read (REFUSED, not an
   * admin's Reject). The last good data stays live; the count clears when a newer file of that log is in use.
   */
  failedSyncs: z.number().int().min(0),
  /** Those files, newest first (at most 5), with `refusedReason`. */
  failedFiles: z.array(FileSummarySchema).max(5),
  /**
   * Logs whose file in use was deleted from, or moved out of, its watched SharePoint folder. Their data stays live; the
   * count clears when the file is back or a newer file of the log is in use.
   */
  missingLogs: z.number().int().min(0),
  /** Those files, longest gone first (at most 5). */
  missingFiles: z.array(MissingFileSchema).max(5),
  /** Admins only: refused SharePoint files that belong to no project. */
  unmatchedCount: z.number().int().min(0).optional(),
  /** Those files, newest first (at most 5). */
  unmatchedFiles: z.array(UnmatchedFileSchema).max(5).optional(),
});

export type UnmatchedFile = z.infer<typeof UnmatchedFileSchema>;
export type MissingFile = z.infer<typeof MissingFileSchema>;
export type ImportAttention = z.infer<typeof ImportAttentionSchema>;
