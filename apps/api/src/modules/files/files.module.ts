import { Module } from '@nestjs/common';
import type { Logger } from 'pino';
import { LOGGER } from '../../common';
import { APP_CONFIG, type AppConfig } from '../../platform/config';
import { DeleteAttachment } from './application/delete-attachment';
import { DownloadAttachment } from './application/download-attachment';
import { ListAttachments } from './application/list-attachments';
import { MALWARE_SCAN_PORT } from './application/malware-scan-port';
import { ATTACHMENT_REPOSITORY } from './application/ports';
import { STORAGE_PORT } from './application/storage-port';
import { UploadAttachment } from './application/upload-attachment';
import { AttachmentsController } from './http/attachments.controller';
import { createMalwareScanner } from './infrastructure/create-malware-scanner';
import { createStorage } from './infrastructure/create-storage';
import { PrismaAttachmentRepository } from './infrastructure/prisma-attachment.repository';

/**
 * Bounded context `files` (docs/02 §3). Owner: backend-engineer (be-submittals).
 * Attachments (app-only, always allowed) and the `StoragePort` that `importing` also uses for the log files it keeps.
 * The adapter is chosen by `STORAGE_DRIVER` (ADR-0002): `local` disk or `azure-blob`. The optional malware scan of
 * attachments by `MALWARE_SCAN_DRIVER`: `none` (default) or `clamav`.
 */
@Module({
  controllers: [AttachmentsController],
  providers: [
    { provide: STORAGE_PORT, inject: [APP_CONFIG], useFactory: (config: AppConfig) => createStorage(config.storage) },
    {
      provide: MALWARE_SCAN_PORT,
      inject: [APP_CONFIG, LOGGER],
      useFactory: (config: AppConfig, logger: Logger) => createMalwareScanner(config.malwareScan, logger),
    },
    { provide: ATTACHMENT_REPOSITORY, useClass: PrismaAttachmentRepository },
    ListAttachments,
    UploadAttachment,
    DownloadAttachment,
    DeleteAttachment,
  ],
  exports: [STORAGE_PORT],
})
export class FilesModule {}
