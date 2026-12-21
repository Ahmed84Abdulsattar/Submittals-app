import type { DbClient } from '../../../database';
import { UPLOAD_NOTE_PREFIX, uploadStorageKey } from '../../integrations/sharepoint';

/** Key of the note made for the copy of a deleted file (read by `PrismaKeptUploads` through the upload-note prefix). */
export const deletedFileNoteKey = (fileId: string): string => `${UPLOAD_NOTE_PREFIX}pruned.${fileId}`;

/**
 * The one way a deleted source file's stored copy is removed: a fresh upload note names it, and `importing.sweep-uploads`
 * deletes the bytes once the note is 48 hours old, unless a file (or a newer note) still names the same reference. Call it
 * in the transaction that deletes the file, so the note rolls back with it. A SharePoint reference (`sp:`) or none has no
 * copy of ours: nothing is noted.
 */
export async function handCopyToSweep(db: DbClient, fileId: string, storageRef: string | null): Promise<void> {
  if (storageRef === null || uploadStorageKey(storageRef) === null) return;
  const key = deletedFileNoteKey(fileId);
  const value = JSON.stringify({ uploadedBy: null, storageKey: storageRef });
  await db.integrationState.upsert({ where: { key }, create: { key, value }, update: { value } });
}
