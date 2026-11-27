import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { UPLOAD_FILE_STORE, type UploadFileStore } from './ports';
import { uploadRef } from '../domain/source-ref';

export interface RegisteredUpload {
  /** Pass to `SourceFilesPort.download`; also the reference of `SourceFileChanged`. */
  readonly sourceFileRef: string;
  /** SHA-256 of the bytes (hex): a changed upload has a new one, the same bytes the same one. */
  readonly sha256: string;
  readonly sizeBytes: number;
}

/**
 * Manual upload, the fallback source (ADR-0008, ADR-0009): keeps the bytes behind the storage port and hands back a
 * reference. The caller (importing's upload endpoint) starts the sync itself, because it must answer with the run.
 */
@Injectable()
export class RegisterUpload {
  constructor(@Inject(UPLOAD_FILE_STORE) private readonly store: UploadFileStore) {}

  async execute(bytes: Uint8Array): Promise<RegisteredUpload> {
    const key = randomUUID();
    await this.store.put(key, bytes);
    return {
      sourceFileRef: uploadRef(key),
      sha256: createHash('sha256').update(bytes).digest('hex'),
      sizeBytes: bytes.byteLength,
    };
  }
}
