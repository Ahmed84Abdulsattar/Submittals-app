import type { AppConfig } from '../../../platform/config';
import type { StoragePort } from '../application/storage-port';
import { AzureBlobStorageAdapter } from './azure-blob-storage.adapter';
import { LocalStorageAdapter } from './local-storage.adapter';

/** The adapter of `STORAGE_DRIVER` (ADR-0002): one setting moves the files from a disk to an Azure container. */
export function createStorage(config: AppConfig['storage']): StoragePort {
  return config.driver === 'local'
    ? new LocalStorageAdapter(config.localPath)
    : new AzureBlobStorageAdapter({
        connectionString: config.connectionString,
        container: config.container,
      });
}
