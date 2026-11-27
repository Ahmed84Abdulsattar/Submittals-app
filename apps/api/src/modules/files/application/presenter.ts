import type { Attachment } from '@innovo/contracts';
import type { AttachmentRecord } from './ports';

/** The attachment as the API shows it. */
export function toAttachment(record: AttachmentRecord): Attachment {
  return {
    id: record.id,
    submittalId: record.submittalId,
    fileName: record.fileName,
    contentType: record.contentType,
    sizeBytes: record.sizeBytes,
    uploadedBy: { id: record.uploadedBy.id, name: record.uploadedBy.name },
    createdAt: record.createdAt.toISOString(),
    downloadUrl: `/api/projects/${record.projectId}/submittals/${record.submittalId}/attachments/${record.id}`,
  };
}
