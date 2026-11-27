import { Inject, Injectable } from '@nestjs/common';
import { STORAGE_PORT, type StoragePort } from '../../../files';
import type { UploadFileStore } from '../application/ports';
import { UPLOAD_STORAGE_PREFIX as PREFIX } from '../domain/source-ref';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Manual-upload adapter: the bytes go behind the files module's StoragePort (local disk or Azure Blob). */
@Injectable()
export class StorageUploadStore implements UploadFileStore {
  constructor(@Inject(STORAGE_PORT) private readonly storage: StoragePort) {}

  put(key: string, bytes: Uint8Array): Promise<void> {
    return this.storage.put(`${PREFIX}${key}`, bytes, XLSX);
  }

  get(key: string): Promise<Uint8Array | null> {
    return this.storage.get(`${PREFIX}${key}`);
  }
}
