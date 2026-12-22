import { Inject, Injectable } from '@nestjs/common';
import { AttachmentDeleteNotAllowedError, AttachmentNotFoundError } from '../domain/errors';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { attachmentAudit } from './attachment-audit';
import { ATTACHMENT_REPOSITORY, type Actor, type AttachmentRepository } from './ports';
import { STORAGE_PORT, type StoragePort } from './storage-port';

/**
 * The uploader, a Technical Manager or an admin may delete; everyone else is refused. The record
 * goes with its `attachment.deleted` audit entry in one transaction; the bytes are removed after the commit.
 */
@Injectable()
export class DeleteAttachment {
  constructor(
    @Inject(ATTACHMENT_REPOSITORY) private readonly attachments: AttachmentRepository,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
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
      const { fileName, contentType, sizeBytes } = record;
      const detail = { submittalId, fileName, contentType, sizeBytes };
      await this.audit.record(attachmentAudit('attachment.deleted', actor.userId, projectId, attachmentId, detail));
    });
    await this.storage.delete(record.storageKey);
  }
}
