/**
 * Where bytes live (ADR-0002): a local directory on an on-premise server or an Azure Blob container, chosen by
 * `STORAGE_DRIVER`. Used by attachments here and by `importing` for the log files it keeps (SourceFile.storageKey).
 * Keys are `/`-separated segments of `[A-Za-z0-9._-]`; an adapter refuses anything else.
 */
export interface StoragePort {
  /** Stores (or replaces) the bytes under `key`. */
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** The bytes under `key`, or null when there are none. */
  get(key: string): Promise<Uint8Array | null>;
  /** Removes the bytes; a missing key is not an error. */
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export const STORAGE_PORT = Symbol('STORAGE_PORT');
