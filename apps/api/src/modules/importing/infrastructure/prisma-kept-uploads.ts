import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { TransactionRunner } from '../../../database';
import { STORAGE_PORT, type StoragePort } from '../../files';
import { uploadStorageKey } from '../../integrations/sharepoint';
import type { KeptUploads, UploadNote } from '../application/sweep-uploads.use-case';

/** More than a day ever brings; the rest waits for the next night. */
const MAX_NOTES = 2_000;

const NoteSchema = z.object({ storageKey: z.string() });

function refOf(value: string): string | null {
  try {
    return NoteSchema.parse(JSON.parse(value)).storageKey;
  } catch {
    return null;
  }
}

/**
 * Every note of `upload_notes` (importing's own table, ADR-0032): the one `RegisterUpload` makes of every copy, the
 * analysed uploads that wait for their import (they name the copy too, also those from before copies were noted) and
 * the copies of deleted files.
 */
@Injectable()
export class PrismaKeptUploads implements KeptUploads {
  constructor(
    @Inject(TransactionRunner) private readonly tx: TransactionRunner,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async notedBefore(before: Date): Promise<readonly UploadNote[]> {
    const rows = await this.tx.current().uploadNote.findMany({
      where: { updatedAt: { lt: before } },
      orderBy: { updatedAt: 'asc' },
      take: MAX_NOTES,
    });
    return rows.map((r) => ({ id: r.key, ref: refOf(r.value) }));
  }

  async inUse(refs: readonly string[], since: Date): Promise<ReadonlySet<string>> {
    const db = this.tx.current();
    const files = await db.sourceFile.findMany({ where: { storageKey: { in: [...refs] } }, select: { storageKey: true } });
    const recent = await db.uploadNote.findMany({
      where: { updatedAt: { gte: since } },
      select: { value: true },
    });
    const used = [...files.map((f) => f.storageKey), ...recent.map((r) => refOf(r.value))];
    // Only the references asked about: a newer note about another copy says nothing of these.
    const asked = new Set(refs);
    return new Set(used.filter((ref): ref is string => ref !== null && asked.has(ref)));
  }

  /** Only ever below `log-uploads/`: a reference of any other kind has no copy of ours. */
  async deleteCopy(ref: string): Promise<void> {
    const key = uploadStorageKey(ref);
    if (key !== null) await this.storage.delete(key);
  }

  async forget(noteId: string): Promise<void> {
    await this.tx.current().uploadNote.deleteMany({ where: { key: noteId } });
  }
}
