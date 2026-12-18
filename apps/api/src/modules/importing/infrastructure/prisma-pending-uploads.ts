import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, isUuid } from '../../../database';
import { UPLOAD_NOTE_PREFIX } from '../../integrations/sharepoint';
import type { PendingUpload, PendingUploads } from '../application/ports';

const KEY = (uploadId: string): string => `${UPLOAD_NOTE_PREFIX}${uploadId}`;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Uploads waiting for the admin's column mapping, kept in `integration_state` for 24 hours. */
@Injectable()
export class PrismaPendingUploads implements PendingUploads {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async save(upload: PendingUpload): Promise<void> {
    const value = JSON.stringify(upload);
    await this.tx.current().integrationState.upsert({ where: { key: KEY(upload.uploadId) }, create: { key: KEY(upload.uploadId), value }, update: { value } });
  }

  async find(uploadId: string, projectId: string, now: Date): Promise<PendingUpload | null> {
    const row = await this.tx.current().integrationState.findUnique({ where: { key: KEY(uploadId) } });
    if (row === null) return null;
    const upload = JSON.parse(row.value) as PendingUpload;
    const fresh = now.getTime() - new Date(upload.createdAt).getTime() < MAX_AGE_MS;
    return upload.projectId === projectId && fresh ? upload : null;
  }

  async findById(uploadId: string, now: Date): Promise<PendingUpload | null> {
    // The id comes from the URL, and other notes share the prefix.
    if (!isUuid(uploadId)) return null;
    const row = await this.tx.current().integrationState.findUnique({ where: { key: KEY(uploadId) } });
    if (row === null) return null;
    const upload = JSON.parse(row.value) as PendingUpload;
    return now.getTime() - new Date(upload.createdAt).getTime() < MAX_AGE_MS ? upload : null;
  }

  async delete(uploadId: string): Promise<void> {
    await this.tx.current().integrationState.deleteMany({ where: { key: KEY(uploadId) } });
  }
}
