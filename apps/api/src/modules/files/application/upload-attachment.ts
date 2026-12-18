import { createHash, randomUUID } from 'node:crypto';
import { MAX_ATTACHMENT_BYTES, type Attachment } from '@innovo/contracts';
import { checkFileContent } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import {
  AttachmentContentRefusedError,
  AttachmentFileMissingError,
  AttachmentTargetNotFoundError,
  AttachmentTooLargeError,
  AttachmentTypeNotAllowedError,
} from '../domain/errors';
import { safeFileName } from '../../../platform/file-name';
import { contentTypeOf, isAllowedClientType } from '../domain/file-names';
import {
  ATTACHMENT_AUDIT,
  ATTACHMENT_REPOSITORY,
  ATTACHMENT_UNIT_OF_WORK,
  type AttachmentAuditTrail,
  type AttachmentRecord,
  type AttachmentRepository,
  type AttachmentUnitOfWork,
  type NewAttachment,
} from './ports';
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
 * that type (magic bytes; no macros in .docx / .xlsx; .txt is plain UTF-8), security review M3.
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
    @Inject(ATTACHMENT_AUDIT) private readonly audit: AttachmentAuditTrail,
    @Inject(ATTACHMENT_UNIT_OF_WORK) private readonly unitOfWork: AttachmentUnitOfWork,
  ) {}

  async execute(input: UploadAttachmentInput): Promise<Attachment> {
    const { projectId, submittalId, file } = input;
    if (!(await this.attachments.submittalExists(projectId, submittalId)))
      throw new AttachmentTargetNotFoundError(submittalId);
    if (file === undefined) throw new AttachmentFileMissingError();
    const contentType = checkedContentType(file);
    const id = randomUUID();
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
        sha256: createHash('sha256').update(file.bytes).digest('hex'),
        uploadedById: input.uploadedById,
      });
      return toAttachment(record);
    } catch (error) {
      await this.storage.delete(storageKey);
      throw error;
    }
  }

  /** The record and its `attachment.uploaded` audit entry in one transaction. */
  private save(attachment: NewAttachment): Promise<AttachmentRecord> {
    return this.unitOfWork.run(async () => {
      const record = await this.attachments.insert(attachment);
      await this.audit.record({
        projectId: attachment.projectId,
        actorId: attachment.uploadedById,
        action: 'attachment.uploaded',
        attachmentId: attachment.id,
        detail: {
          submittalId: attachment.submittalId,
          fileName: attachment.fileName,
          contentType: attachment.contentType,
          sizeBytes: attachment.sizeBytes,
        },
      });
      return record;
    });
  }
}
