import { DomainError, type ContentRefusal } from '@innovo/domain';

/** Typed failures of `files` (CONTRIBUTING.md section 5). The HTTP layer maps each `code` to a problem. */

/** The row an attachment hangs off does not exist in the project. HTTP 404. */
export class AttachmentTargetNotFoundError extends DomainError {
  readonly code = 'SUBMITTAL_NOT_FOUND';

  constructor(readonly submittalId: string) {
    super(`Submittal "${submittalId}" was not found.`);
    this.name = 'AttachmentTargetNotFoundError';
  }
}

/** The attachment does not exist on that row, or its bytes are gone. HTTP 404. */
export class AttachmentNotFoundError extends DomainError {
  readonly code = 'ATTACHMENT_NOT_FOUND';

  constructor(readonly attachmentId: string) {
    super(`Attachment "${attachmentId}" was not found.`);
    this.name = 'AttachmentNotFoundError';
  }
}

/** No `file` part in the upload. HTTP 400. */
export class AttachmentFileMissingError extends DomainError {
  readonly code = 'ATTACHMENT_FILE_MISSING';

  constructor() {
    super('Send the file in a "file" form field.');
    this.name = 'AttachmentFileMissingError';
  }
}

/** The extension (or the declared content type) is not on the allow-list. HTTP 400. */
export class AttachmentTypeNotAllowedError extends DomainError {
  readonly code = 'ATTACHMENT_TYPE_NOT_ALLOWED';

  constructor(readonly fileName: string) {
    super(`"${fileName}" is not an allowed file type.`);
    this.name = 'AttachmentTypeNotAllowedError';
  }
}

/** The file is larger than the attachment limit. HTTP 400. */
export class AttachmentTooLargeError extends DomainError {
  readonly code = 'ATTACHMENT_TOO_LARGE';

  constructor(readonly maxBytes: number) {
    super(`The file is larger than ${Math.round(maxBytes / (1024 * 1024))} MB.`);
    this.name = 'AttachmentTooLargeError';
  }
}

/** Only the uploader, a Technical Manager or an admin may delete an attachment (security review L3). HTTP 403. */
export class AttachmentDeleteNotAllowedError extends DomainError {
  readonly code = 'ATTACHMENT_DELETE_NOT_ALLOWED';

  constructor() {
    super('Only the uploader, a Technical Manager or an admin can delete an attachment.');
    this.name = 'AttachmentDeleteNotAllowedError';
  }
}

const REFUSAL_MESSAGES: Readonly<Record<ContentRefusal, string>> = {
  CONTENT_MISMATCH: 'its content does not match the file type of its name',
  MACRO_ENABLED: 'it contains macros (a VBA project); save it without macros as .docx or .xlsx',
  TEXT_NOT_PLAIN: 'it is not plain UTF-8 text',
};

/** The bytes are not what the extension promises, carry macros, or are not plain text (security review M3). HTTP 415. */
export class AttachmentContentRefusedError extends DomainError {
  readonly code = 'ATTACHMENT_CONTENT_REFUSED';

  constructor(
    readonly fileName: string,
    readonly reason: ContentRefusal,
  ) {
    super(`"${fileName}" is not accepted: ${REFUSAL_MESSAGES[reason]}.`);
    this.name = 'AttachmentContentRefusedError';
  }
}
