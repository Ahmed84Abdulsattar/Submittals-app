import type { LogType } from '@innovo/domain';

/** A file in a watched SharePoint folder, as the Graph delta query reports it. */
export interface RemoteFile {
  readonly itemId: string;
  readonly name: string;
  /** Which watched folder it sits in: SD or MS. */
  readonly logType: LogType;
  readonly eTag: string;
  /** ISO 8601 UTC: the file's last-saved time (the "Overdue Days as of" time). */
  readonly lastModifiedAt: string;
  readonly sizeBytes: number | null;
  /** Folder path of the watched folder (for the source file listing). */
  readonly folderPath: string;
}

export interface ChangeSet {
  /** New or changed `.xlsx` files in the watched folders. */
  readonly files: readonly RemoteFile[];
  /**
   * Items that are no log in a watched folder any more: deleted, moved elsewhere or no longer an `.xlsx`. The library holds
   * other files too, so most ids are unknown to the app. The data of a file that left stays live.
   */
  readonly goneItemIds: readonly string[];
  /** Store it and pass it to the next `pollChanges` (a Graph delta link). */
  readonly nextToken: string;
  /**
   * True only when `files` is a complete listing of every watched folder (each one read to its last page): then a known
   * file that is not in it left the folders. A partial or failed listing is an error, never a ChangeSet.
   */
  readonly complete?: boolean;
}

/**
 * Where log files come from (ADR-0008, ADR-0009). Two adapters sit behind it: Microsoft Graph (watches the SD and MS
 * folders) and manual upload. Callers never see which one served a reference.
 */
export interface SourceFilesPort {
  /** Changes in the watched folders since `token` (null = every file). Empty when SharePoint sync is off. */
  pollChanges(token: string | null): Promise<ChangeSet>;
  /**
   * The bytes of the file version behind a reference (`sp:<itemId>` or `upload:<key>`). A SharePoint file above the import
   * limit is a SourceFileTooLargeError.
   */
  download(ref: string): Promise<Uint8Array>;
  /** Name, eTag and last-saved time of the file's current version; null for uploads and for a file that is gone. */
  describe(ref: string): Promise<RemoteFile | null>;
}
export const SOURCE_FILES = Symbol('SOURCE_FILES');

/** Small durable key/value store for the integration (Graph delta link, encrypted delegated token). */
export interface IntegrationStateStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}
export const INTEGRATION_STATE = Symbol('INTEGRATION_STATE');

/**
 * Where the note of a kept upload is written before its bytes are stored. The notes are importing's (its nightly sweep
 * deletes the copies nothing refers to); they are not part of the integration state above.
 */
export interface UploadNoteWriter {
  set(key: string, value: string): Promise<void>;
}
export const UPLOAD_NOTES = Symbol('UPLOAD_NOTES');

/** Where manual uploads are kept until the sync has read them (adapter over the files module's StoragePort). */
export interface UploadFileStore {
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
}
export const UPLOAD_FILE_STORE = Symbol('UPLOAD_FILE_STORE');

export interface DeviceCodeChallenge {
  readonly userCode: string;
  readonly verificationUri: string;
  readonly expiresInSeconds: number;
  readonly message: string;
}

export type SignInState = 'NOT_REQUIRED' | 'SIGNED_OUT' | 'PENDING' | 'SIGNED_IN' | 'EXPIRED' | 'FAILED';

export interface SignInStatus {
  readonly state: SignInState;
  readonly challenge: DeviceCodeChallenge | null;
}

/** Delegated-mode sign-in (device-code flow, ADR-0008 point 3). In `app` mode there is nothing to do. */
export interface SharePointSignIn {
  start(): Promise<DeviceCodeChallenge>;
  status(): Promise<SignInStatus>;
}
export const SHAREPOINT_SIGN_IN = Symbol('SHAREPOINT_SIGN_IN');

export const DELTA_STATE_KEY = 'sharepoint.delta';
export const LAST_POLL_STATE_KEY = 'sharepoint.last-poll';
/** When the folders were last listed in full. */
export const LAST_LISTING_STATE_KEY = 'sharepoint.last-listing';
