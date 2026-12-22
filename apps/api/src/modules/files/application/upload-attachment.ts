import { createHash, randomUUID } from 'node:crypto';
import { MAX_ATTACHMENT_BYTES, type Attachment } from '@innovo/contracts';
import { checkFileContent } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import {
  AttachmentContentRefusedError,
  AttachmentFileMissingError,
  AttachmentInfectedError,
  AttachmentTargetNotFoundError,
  AttachmentTooLargeError,
  AttachmentTypeNotAllowedError,
} from '../domain/errors';
import { safeFileName } from '../../../platform/file-name';
import { contentTypeOf, isAllowedClientType } from '../domain/file-names';
import type { ScanStatus } from '../domain/malware';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { attachmentAudit } from './attachment-audit';
import { ATTACHMENT_REPOSITORY, type AttachmentRecord, type AttachmentRepository, type NewAttachment } from './ports';
import { MALWARE_SCAN_PORT, type MalwareScanPort } from './malware-scan-port';
import { toAttachment } from './presenter';
import { STORAGE_PORT, type StoragePort } from './storage-port';

export interface UploadedFile {
  readonly originalName: string;
  /** Content type the client declared; only used to refuse a wrong declaration. */
  readonly declaredType: string;
  readonly bytes: Uint8Array;
}

export interface UploadAttachmentInput {
  readonly projectId: string;
  readonly submittalId: string;
  readonly uploadedById: string;
  readonly file: UploadedFile | undefined;
}

/**
 * The stored content type comes from the extension allow-list, never from the client, and the bytes must really be
 * that type (magic bytes; no macros in .docx / .xlsx; .txt is plain UTF-8).
 */
function checkedContentType(file: UploadedFile): string {
  if (file.bytes.byteLength > MAX_ATTACHMENT_BYTES)
    throw new AttachmentTooLargeError(MAX_ATTACHMENT_BYTES);
  const type = contentTypeOf(file.originalName);
  if (type === undefined || !isAllowedClientType(file.declaredType))
    throw new AttachmentTypeNotAllowedError(file.originalName);
  const refusal = checkFileContent(type, file.bytes);
  if (refusal !== null) throw new AttachmentContentRefusedError(file.originalName, refusal);
  return type;
}

/** App-only attachment on a row: always allowed (also with ALLOW_LOG_EDITS=false), never touched by a sync. Audited. */
@Injectable()
export class UploadAttachment {
  constructor(
    @Inject(ATTACHMENT_REPOSITORY) private readonly attachments: AttachmentRepository,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(MALWARE_SCAN_PORT) private readonly scanner: MalwareScanPort,
  ) {}

  async execute(input: UploadAttachmentInput): Promise<Attachment> {
    const { projectId, submittalId, file } = input;
    if (!(await this.attachments.submittalExists(projectId, submittalId)))
      throw new AttachmentTargetNotFoundError(submittalId);
    if (file === undefined) throw new AttachmentFileMissingError();
    const contentType = checkedContentType(file);
    const id = randomUUID();
    const scanStatus = await this.scanned(input, file, { id, contentType });
    const storageKey = `attachments/${projectId}/${submittalId}/${id}`;
    await this.storage.put(storageKey, file.bytes, contentType);
    try {
      const record = await this.save({
        id,
        projectId,
        submittalId,
        fileName: safeFileName(file.originalName),
        contentType,
        sizeBytes: file.bytes.byteLength,
        storageKey,
        scanStatus,
        sha256: createHash('sha256').update(file.bytes).digest('hex'),
        uploadedById: input.uploadedById,
      });
      return toAttachment(record);
    } catch (error) {
      await this.storage.delete(storageKey);
      throw error;
    }
  }

  /**
   * What the optional malware scanner says, before anything is stored (owner decision 21 Dec 2026). An infected file is
   * refused and the attempt audited (`attachment.infected`); a scanner that gives no verdict refuses the upload too.
   */
  private async scanned(
    input: UploadAttachmentInput,
    file: UploadedFile,
    stored: { readonly id: string; readonly contentType: string },
  ): Promise<ScanStatus> {
    if (!this.scanner.scanning) return 'NOT_SCANNED';
    const verdict = await this.scanner.scan(file.bytes);
    if (verdict === 'CLEAN') return verdict;
    const { projectId, submittalId, uploadedById } = input;
    const fileName = safeFileName(file.originalName);
    const detail = { submittalId, fileName, contentType: stored.contentType, sizeBytes: file.bytes.byteLength };
    await this.audit.record(attachmentAudit('attachment.infected', uploadedById, projectId, stored.id, detail));
    throw new AttachmentInfectedError(file.originalName);
  }

  /** The record and its `attachment.uploaded` audit entry in one transaction. */
  private save(attachment: NewAttachment): Promise<AttachmentRecord> {
    return this.unitOfWork.run(async () => {
      const record = await this.attachments.insert(attachment);
      const { projectId, submittalId, fileName, contentType, sizeBytes } = attachment;
      const detail = { submittalId, fileName, contentType, sizeBytes };
      await this.audit.record(attachmentAudit('attachment.uploaded', attachment.uploadedById, projectId, attachment.id, detail));
      return record;
    });
  }
}
