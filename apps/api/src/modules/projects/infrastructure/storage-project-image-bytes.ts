import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { LOGGER } from '../../../common';
import { STORAGE_PORT, type StoragePort } from '../../files';
import type { ProjectImageBytes } from '../application/project-image-ports';
import { PROJECT_IMAGE_CONTENT_TYPE } from '../domain';

/** Photo renditions through files' StoragePort (local disk or Azure Blob, by STORAGE_DRIVER). */
@Injectable()
export class StorageProjectImageBytes implements ProjectImageBytes {
  constructor(
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  put(key: string, bytes: Uint8Array): Promise<void> {
    return this.storage.put(key, bytes, PROJECT_IMAGE_CONTENT_TYPE);
  }

  get(key: string): Promise<Uint8Array | null> {
    return this.storage.get(key);
  }

  async removeQuietly(keys: readonly string[]): Promise<void> {
    for (const key of new Set(keys)) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.warn({ err: error, storageKey: key }, 'project photo: stored bytes not removed');
      }
    }
  }
}
