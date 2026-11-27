import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type {
  AttachmentAuditEntry,
  AttachmentAuditTrail,
  AttachmentUnitOfWork,
} from '../application/ports';

/** `audit_log` writer of attachments (attachment.uploaded / attachment.deleted), joins the ambient transaction. */
@Injectable()
export class PrismaAttachmentAuditTrail implements AttachmentAuditTrail {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: AttachmentAuditEntry): Promise<void> {
    const detail = { ...entry.detail };
    await this.runner.current().auditLog.create({
      data: {
        projectId: entry.projectId,
        actorId: entry.actorId,
        action: entry.action,
        entityType: 'attachment',
        entityId: entry.attachmentId,
        ...(entry.action === 'attachment.uploaded' ? { after: detail } : { before: detail }),
      },
    });
  }
}

@Injectable()
export class PrismaAttachmentUnitOfWork implements AttachmentUnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
