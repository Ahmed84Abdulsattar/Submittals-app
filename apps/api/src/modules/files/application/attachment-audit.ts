import type { AuditRecord } from '../../../platform/persistence';
import type { AttachmentAuditDetail } from './ports';

export type AttachmentAction =
  | 'attachment.uploaded'
  | 'attachment.deleted'
  | 'attachment.downloaded'
  /** An upload the malware scanner refused: the file is not stored; the entry keeps what was offered. */
  | 'attachment.infected';

/**
 * The `audit_log` entry of an attachment: an upload keeps the file it added as `after`; a delete or a download keeps
 * the file it removed or read as `before` (the bytes stay in storage; the name and size identify them).
 */
export function attachmentAudit(
  action: AttachmentAction,
  actorId: string,
  projectId: string,
  attachmentId: string,
  detail: AttachmentAuditDetail,
): AuditRecord {
  const file = { ...detail };
  return {
    action,
    entityType: 'attachment',
    entityId: attachmentId,
    projectId,
    actorId,
    ...(action === 'attachment.uploaded' ? { after: file } : { before: file }),
  };
}
