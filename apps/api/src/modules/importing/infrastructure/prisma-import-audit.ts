import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { AuditEntry, ImportAudit } from '../application/ports';

/** `audit_log` writer of `importing`: joins the decision's transaction, so the trail commits with the change. */
@Injectable()
export class PrismaImportAudit implements ImportAudit {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.tx.current().auditLog.create({
      data: {
        projectId: entry.projectId,
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.action === 'source-file.deleted' ? 'source_file' : 'sync_run',
        entityId: entry.runId,
        after: { ...entry.detail },
      },
    });
  }
}
