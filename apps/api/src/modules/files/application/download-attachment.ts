import { Inject, Injectable } from '@nestjs/common';
import { AttachmentNotFoundError } from '../domain/errors';
import { ATTACHMENT_REPOSITORY, type AttachmentRepository } from './ports';
import { STORAGE_PORT, type StoragePort } from './storage-port';

export interface AttachmentDownload {
  readonly bytes: Uint8Array;
  readonly fileName: string;
  readonly contentType: string;
}

@Injectable()
export class DownloadAttachment {
  constructor(
    @Inject(ATTACHMENT_REPOSITORY) private readonly attachments: AttachmentRepository,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async execute(
    projectId: string,
    submittalId: string,
    attachmentId: string,
  ): Promise<AttachmentDownload> {
    const record = await this.attachments.find(projectId, submittalId, attachmentId);
    const bytes = record === null ? null : await this.storage.get(record.storageKey);
    if (record === null || bytes === null) throw new AttachmentNotFoundError(attachmentId);
    return { bytes, fileName: record.fileName, contentType: record.contentType };
  }
}
