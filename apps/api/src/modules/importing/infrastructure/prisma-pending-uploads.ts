import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, isUuid } from '../../../database';
import { UPLOAD_NOTE_PREFIX } from '../../integrations/sharepoint';
import type { PendingUpload, PendingUploads } from '../application/ports';

const KEY = (uploadId: string): string => `${UPLOAD_NOTE_PREFIX}${uploadId}`;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Analysed uploads waiting for their commit (D30), kept in `upload_notes` (importing's own table, ADR-0032) for 24 hours. */
@Injectable()
export class PrismaPendingUploads implements PendingUploads {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async save(upload: PendingUpload): Promise<void> {
    const value = JSON.stringify(upload);
    await this.tx.current().uploadNote.upsert({ where: { key: KEY(upload.uploadId) }, create: { key: KEY(upload.uploadId), value }, update: { value } });
  }

  async findById(uploadId: string, now: Date): Promise<PendingUpload | null> {
    // The id comes from the URL, and other notes share the prefix.
    if (!isUuid(uploadId)) return null;
    const row = await this.tx.current().uploadNote.findUnique({ where: { key: KEY(uploadId) } });
    if (row === null) return null;
    const upload = JSON.parse(row.value) as PendingUpload;
    return now.getTime() - new Date(upload.createdAt).getTime() < MAX_AGE_MS ? upload : null;
  }

  async delete(uploadId: string): Promise<void> {
    await this.tx.current().uploadNote.deleteMany({ where: { key: KEY(uploadId) } });
  }
}
