import type { ScanStatus } from '../domain/malware';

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
  /** What the optional malware scan said (NOT_SCANNED without a scanner). */
  readonly scanStatus: ScanStatus;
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
  /** Records the verdict of a scan made after the upload (a file stored before the scanner was switched on). */
  setScanStatus(attachmentId: string, status: ScanStatus): Promise<void>;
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

