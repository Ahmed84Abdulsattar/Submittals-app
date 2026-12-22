/**
 * Public API of `files`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * `STORAGE_PORT` / `StoragePort`: where bytes live (local disk or Azure Blob by STORAGE_DRIVER). `importing` keeps the
 * log files it syncs there (`SourceFile.storageKey`); import `FilesModule` to inject it.
 */
export { FilesModule } from './files.module';
export { STORAGE_PORT, type StoragePort } from './application/storage-port';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { FILES_PROBLEMS } from './http/files-problems';
