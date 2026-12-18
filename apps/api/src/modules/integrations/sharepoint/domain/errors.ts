import { DomainError } from '@innovo/domain';

/** A source-file reference that no adapter handed out (`sp:<itemId>` or `upload:<key>`). */
export class InvalidSourceRefError extends DomainError {
  readonly code = 'INVALID_SOURCE_REF';

  constructor(readonly ref: string) {
    super(`"${ref}" is not a source file reference`);
    this.name = 'InvalidSourceRefError';
  }
}

/** SHAREPOINT_ENABLED=false: the Graph adapter is off, manual upload still works (ADR-0009). */
export class SharePointDisabledError extends DomainError {
  readonly code = 'SHAREPOINT_DISABLED';

  constructor() {
    super('SharePoint sync is switched off on this server (SHAREPOINT_ENABLED=false)');
    this.name = 'SharePointDisabledError';
  }
}

/** Delegated mode and nobody has completed the device-code sign-in yet (or the refresh token was revoked). */
export class SharePointSignInRequiredError extends DomainError {
  readonly code = 'SHAREPOINT_SIGN_IN_REQUIRED';

  constructor() {
    super('SharePoint sign-in is required: an admin must complete the device-code sign-in');
    this.name = 'SharePointSignInRequiredError';
  }
}

/** Microsoft Graph or the Entra token endpoint answered with an error. The message never contains a token. */
export class GraphRequestError extends DomainError {
  readonly code = 'GRAPH_REQUEST_FAILED';

  constructor(
    readonly status: number,
    readonly what: string,
    /** The error code in Graph's answer (e.g. resyncRequired), when it gave one. */
    readonly graphCode: string | null = null,
  ) {
    super(`Microsoft Graph request failed (${status}${graphCode === null ? '' : ` ${graphCode}`}): ${what}`);
    this.name = 'GraphRequestError';
  }
}

/** A watched folder does not exist in the site's document library (wrong SHAREPOINT_SD_FOLDER / _MS_FOLDER). */
export class WatchedFolderNotFoundError extends DomainError {
  readonly code = 'WATCHED_FOLDER_NOT_FOUND';

  constructor(readonly folder: string) {
    super(`The SharePoint folder "${folder}" was not found in the site's document library`);
    this.name = 'WatchedFolderNotFoundError';
  }
}

/** The stored delegated token cannot be decrypted (SHAREPOINT_TOKEN_KEY changed): sign in again. */
export class TokenDecryptionError extends DomainError {
  readonly code = 'SHAREPOINT_TOKEN_UNREADABLE';

  constructor() {
    super('The stored SharePoint sign-in cannot be read with the current SHAREPOINT_TOKEN_KEY; sign in again');
    this.name = 'TokenDecryptionError';
  }
}

/** Sign-in was requested but the server uses application permissions (`SHAREPOINT_AUTH=app`). */
export class SignInNotRequiredError extends DomainError {
  readonly code = 'SHAREPOINT_SIGN_IN_NOT_REQUIRED';

  constructor() {
    super('This server signs in with application permissions; no device-code sign-in is needed');
    this.name = 'SignInNotRequiredError';
  }
}

/** The file is larger than an import may be; it is not downloaded (or the download was stopped at the limit). */
export class SourceFileTooLargeError extends DomainError {
  readonly code = 'SOURCE_FILE_TOO_LARGE';

  constructor(readonly maxBytes: number) {
    super(`The file is larger than ${Math.floor(maxBytes / (1024 * 1024))} MB, so it was not read`);
    this.name = 'SourceFileTooLargeError';
  }
}

/** The bytes behind a source-file reference are gone (deleted from SharePoint, or the upload copy was removed). */
export class SourceFileUnavailableError extends DomainError {
  readonly code = 'SOURCE_FILE_UNAVAILABLE';

  constructor(readonly ref: string) {
    super(`The source file "${ref}" is no longer available`);
    this.name = 'SourceFileUnavailableError';
  }
}
