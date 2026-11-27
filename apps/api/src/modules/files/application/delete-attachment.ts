import { Inject, Injectable } from '@nestjs/common';
import { AttachmentDeleteNotAllowedError, AttachmentNotFoundError } from '../domain/errors';
import {
  ATTACHMENT_AUDIT,
  ATTACHMENT_REPOSITORY,
  ATTACHMENT_UNIT_OF_WORK,
  type Actor,
  type AttachmentAuditTrail,
  type AttachmentRepository,
  type AttachmentUnitOfWork,
} from './ports';
import { STORAGE_PORT, type StoragePort } from './storage-port';

/**
 * The uploader, a Technical Manager or an admin may delete; everyone else is refused (security review L3). The record
 * goes with its `attachment.deleted` audit entry in one transaction (L5); the bytes are removed after the commit.
 */
@Injectable()
export class DeleteAttachment {
  constructor(
    @Inject(ATTACHMENT_REPOSITORY) private readonly attachments: AttachmentRepository,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(ATTACHMENT_AUDIT) private readonly audit: AttachmentAuditTrail,
    @Inject(ATTACHMENT_UNIT_OF_WORK) private readonly unitOfWork: AttachmentUnitOfWork,
  ) {}

  async execute(
    actor: Actor,
    projectId: string,
    submittalId: string,
    attachmentId: string,
  ): Promise<void> {
    const record = await this.attachments.find(projectId, submittalId, attachmentId);
    if (record === null) throw new AttachmentNotFoundError(attachmentId);
    const allowed = record.uploadedBy.id === actor.userId || actor.isAdmin || actor.canCorrect;
    if (!allowed) throw new AttachmentDeleteNotAllowedError();
    await this.unitOfWork.run(async () => {
      await this.attachments.remove(attachmentId);
      await this.audit.record({
        projectId,
        actorId: actor.userId,
        action: 'attachment.deleted',
        attachmentId,
        detail: {
          submittalId,
          fileName: record.fileName,
          contentType: record.contentType,
          sizeBytes: record.sizeBytes,
        },
      });
    });
    await this.storage.delete(record.storageKey);
  }
}
