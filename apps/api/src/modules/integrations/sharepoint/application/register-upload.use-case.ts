import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { actorContext } from '../../../../platform/actor-context';
import { UPLOAD_FILE_STORE, UPLOAD_NOTES, type UploadFileStore, type UploadNoteWriter } from './ports';
import { UPLOAD_NOTE_PREFIX, uploadRef } from '../domain/source-ref';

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
 * The copy is noted before it is written: whatever happens next, the nightly sweep finds a copy nothing refers to.
 */
@Injectable()
export class RegisterUpload {
  constructor(
    @Inject(UPLOAD_FILE_STORE) private readonly store: UploadFileStore,
    @Inject(UPLOAD_NOTES) private readonly notes: UploadNoteWriter,
  ) {}

  async execute(bytes: Uint8Array): Promise<RegisteredUpload> {
    const key = randomUUID();
    const sourceFileRef = uploadRef(key);
    const actor = actorContext.current();
    const uploadedBy = 'userId' in actor ? actor.userId : null;
    await this.notes.set(`${UPLOAD_NOTE_PREFIX}copy.${key}`, JSON.stringify({ uploadedBy, storageKey: sourceFileRef }));
    await this.store.put(key, bytes);
    return {
      sourceFileRef,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      sizeBytes: bytes.byteLength,
    };
  }
}
