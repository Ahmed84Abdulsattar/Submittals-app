import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../platform/config';
import { DeleteAttachment } from './application/delete-attachment';
import { DownloadAttachment } from './application/download-attachment';
import { ListAttachments } from './application/list-attachments';
import { ATTACHMENT_AUDIT, ATTACHMENT_REPOSITORY, ATTACHMENT_UNIT_OF_WORK } from './application/ports';
import { STORAGE_PORT } from './application/storage-port';
import { UploadAttachment } from './application/upload-attachment';
import { AttachmentsController } from './http/attachments.controller';
import { FilesErrorInterceptor } from './http/files-error.interceptor';
import { createStorage } from './infrastructure/create-storage';
import { PrismaAttachmentAuditTrail, PrismaAttachmentUnitOfWork } from './infrastructure/prisma-attachment-audit';
import { PrismaAttachmentRepository } from './infrastructure/prisma-attachment.repository';

/**
 * Bounded context `files` (docs/02 §3). Owner: backend-engineer (be-submittals).
 * Attachments (app-only, always allowed) and the `StoragePort` that `importing` also uses for the log files it keeps.
 * The adapter is chosen by `STORAGE_DRIVER` (ADR-0002): `local` disk or `azure-blob`.
 */
@Module({
  controllers: [AttachmentsController],
  providers: [
    { provide: STORAGE_PORT, inject: [APP_CONFIG], useFactory: (config: AppConfig) => createStorage(config.storage) },
    { provide: ATTACHMENT_REPOSITORY, useClass: PrismaAttachmentRepository },
    { provide: ATTACHMENT_AUDIT, useClass: PrismaAttachmentAuditTrail },
    { provide: ATTACHMENT_UNIT_OF_WORK, useClass: PrismaAttachmentUnitOfWork },
    FilesErrorInterceptor,
    ListAttachments,
    UploadAttachment,
    DownloadAttachment,
    DeleteAttachment,
  ],
  exports: [STORAGE_PORT],
})
export class FilesModule {}
