export interface UserRef {
  readonly id: string;
  readonly name: string;
}

export interface AttachmentRecord {
  readonly id: string;
  readonly projectId: string;
  readonly submittalId: string;
  readonly fileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly storageKey: string;
  readonly uploadedBy: UserRef;
  readonly createdAt: Date;
}

export type NewAttachment = Omit<AttachmentRecord, 'uploadedBy' | 'createdAt'> & {
  readonly sha256: string;
  readonly uploadedById: string;
};

/** Port of the attachments table. Reads and writes join the ambient transaction when there is one. */
export interface AttachmentRepository {
  /** True when the row exists in the project (any state: attachments survive a soft removal). */
  submittalExists(projectId: string, submittalId: string): Promise<boolean>;
  list(projectId: string, submittalId: string): Promise<AttachmentRecord[]>;
  find(
    projectId: string,
    submittalId: string,
    attachmentId: string,
  ): Promise<AttachmentRecord | null>;
  insert(attachment: NewAttachment): Promise<AttachmentRecord>;
  remove(attachmentId: string): Promise<void>;
}

export const ATTACHMENT_REPOSITORY = Symbol('ATTACHMENT_REPOSITORY');

/** Who is calling, reduced to what attachment rules need (the controller derives it from the session). */
export interface Actor {
  readonly userId: string;
  readonly isAdmin: boolean;
  /** Holds `submittal:correct` (Technical Manager). */
  readonly canCorrect: boolean;
}

/** What the audit keeps of an attachment (the bytes stay in storage; the name and hash identify them). */
export interface AttachmentAuditDetail {
  readonly submittalId: string;
  readonly fileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

/** One `audit_log` entry of an attachment (security review L5): `after` of an upload, `before` of a delete. */
export interface AttachmentAuditEntry {
  readonly projectId: string;
  readonly actorId: string;
  readonly action: 'attachment.uploaded' | 'attachment.deleted';
  readonly attachmentId: string;
  readonly detail: AttachmentAuditDetail;
}

export interface AttachmentAuditTrail {
  record(entry: AttachmentAuditEntry): Promise<void>;
}
export const ATTACHMENT_AUDIT = Symbol('ATTACHMENT_AUDIT');

/** Runs the record change and its audit entry in one transaction. */
export interface AttachmentUnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
export const ATTACHMENT_UNIT_OF_WORK = Symbol('ATTACHMENT_UNIT_OF_WORK');
