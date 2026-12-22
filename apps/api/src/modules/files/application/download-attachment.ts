import { Inject, Injectable } from '@nestjs/common';
import { AttachmentNotCleanError, AttachmentNotFoundError } from '../domain/errors';
import { mayDownload, needsScan } from '../domain/malware';
import { AUDIT_TRAIL, type AuditRecord, type AuditTrail } from '../../../platform/persistence';
import { attachmentAudit, type AttachmentAction } from './attachment-audit';
import { MALWARE_SCAN_PORT, type MalwareScanPort } from './malware-scan-port';
import { ATTACHMENT_REPOSITORY, type AttachmentRecord, type AttachmentRepository } from './ports';
import { STORAGE_PORT, type StoragePort } from './storage-port';

export interface AttachmentDownload {
  readonly bytes: Uint8Array;
  readonly fileName: string;
  readonly contentType: string;
}

/** The audit entry of a download, or of a threat found at download, for `record`. */
function auditOf(action: AttachmentAction, actorId: string, record: AttachmentRecord): AuditRecord {
  const { submittalId, fileName, contentType, sizeBytes } = record;
  return attachmentAudit(action, actorId, record.projectId, record.id, { submittalId, fileName, contentType, sizeBytes });
}

/**
 * The stored file of an attachment. Every download is audited (`attachment.downloaded`: who, which project, which file).
 * With a malware scanner configured only a clean file is handed out (owner decision 21 Dec 2026).
 */
@Injectable()
export class DownloadAttachment {
  constructor(
    @Inject(ATTACHMENT_REPOSITORY) private readonly attachments: AttachmentRepository,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(MALWARE_SCAN_PORT) private readonly scanner: MalwareScanPort,
  ) {}

  async execute(
    actorId: string,
    projectId: string,
    submittalId: string,
    attachmentId: string,
  ): Promise<AttachmentDownload> {
    const record = await this.attachments.find(projectId, submittalId, attachmentId);
    const bytes = record === null ? null : await this.storage.get(record.storageKey);
    if (record === null || bytes === null) throw new AttachmentNotFoundError(attachmentId);
    await this.assertClean(actorId, record, bytes);
    await this.audit.record(auditOf('attachment.downloaded', actorId, record));
    return { bytes, fileName: record.fileName, contentType: record.contentType };
  }

  /**
   * A file stored before the scanner was switched on is scanned now and its verdict kept; a threat found then is
   * audited (`attachment.infected`, the downloader as actor). A file found infected is never handed out.
   */
  private async assertClean(actorId: string, record: AttachmentRecord, bytes: Uint8Array): Promise<void> {
    const { scanning } = this.scanner;
    let status = record.scanStatus;
    if (needsScan(scanning, status)) {
      status = await this.scanner.scan(bytes);
      await this.attachments.setScanStatus(record.id, status);
      if (status === 'INFECTED') await this.audit.record(auditOf('attachment.infected', actorId, record));
    }
    if (!mayDownload(scanning, status)) throw new AttachmentNotCleanError(record.id);
  }
}
