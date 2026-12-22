import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { LOGGER } from '../../../common';
import { STORAGE_PORT, type StoragePort } from '../../files';
import type { AfterDeletion } from '../application/ports';

/** Stored bytes through files' StoragePort; failures are logged, never thrown (already committed). */
@Injectable()
export class StorageAfterDeletion implements AfterDeletion {
  constructor(
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async removeStoredBytes(storageKeys: readonly string[]): Promise<void> {
    for (const key of new Set(storageKeys)) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.warn({ err: error, storageKey: key }, 'project delete: stored bytes not removed');
      }
    }
  }
}
