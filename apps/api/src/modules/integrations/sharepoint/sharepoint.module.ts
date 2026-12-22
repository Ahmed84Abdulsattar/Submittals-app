import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { FilesModule } from '../../files';
import { CheckSharePointConnection, SHAREPOINT_PROBE } from './application/check-connection.use-case';
import { SharePointJobsRegistration } from './application/jobs.registration';
import { PollFolders } from './application/poll-folders.use-case';
import {
  INTEGRATION_STATE,
  SHAREPOINT_SIGN_IN,
  SOURCE_FILES,
  UPLOAD_FILE_STORE,
  UPLOAD_NOTES,
  type IntegrationStateStore,
  type UploadFileStore,
} from './application/ports';
import { RegisterUpload } from './application/register-upload.use-case';
import { SharePointAdmin } from './application/sharepoint-admin.use-case';
import { SharePointAdminController } from './http/sharepoint-admin.controller';
import { GRAPH_FETCH, defaultFetch } from './infrastructure/default-fetch';
import { buildSharePointAdapters, type SharePointAdapters } from './infrastructure/build-adapters';
import { PrismaIntegrationStateStore } from './infrastructure/prisma-state.store';
import { PrismaUploadNotes } from './infrastructure/prisma-upload-notes';
import { RoutingSourceFiles } from './infrastructure/routing-source-files';
import { StorageUploadStore } from './infrastructure/storage-upload-store';

const ADAPTERS = Symbol('SHAREPOINT_ADAPTERS');

/**
 * Bounded context `integrations/sharepoint` (docs/02 §3).
 * `SourceFilesPort` with the Microsoft Graph adapter (the only place that talks to graph.microsoft.com) and the
 * manual-upload adapter; delta polling job; encrypted delegated token (ADR-0008, ADR-0009).
 * `SHAREPOINT_ENABLED=false` leaves only manual upload.
 */
@Module({
  imports: [FilesModule],
  controllers: [SharePointAdminController],
  providers: [
    { provide: GRAPH_FETCH, useValue: defaultFetch },
    { provide: INTEGRATION_STATE, useClass: PrismaIntegrationStateStore },
    { provide: UPLOAD_FILE_STORE, useClass: StorageUploadStore },
    { provide: UPLOAD_NOTES, useClass: PrismaUploadNotes },
    {
      provide: ADAPTERS,
      inject: [APP_CONFIG, INTEGRATION_STATE, GRAPH_FETCH],
      useFactory: (config: AppConfig, state: IntegrationStateStore, fetcher: typeof fetch): SharePointAdapters =>
        buildSharePointAdapters(config.sharepoint, state, fetcher),
    },
    {
      provide: SOURCE_FILES,
      inject: [ADAPTERS, UPLOAD_FILE_STORE],
      useFactory: (adapters: SharePointAdapters, uploads: UploadFileStore) =>
        new RoutingSourceFiles(adapters.graph, uploads),
    },
    { provide: SHAREPOINT_SIGN_IN, inject: [ADAPTERS], useFactory: (a: SharePointAdapters) => a.signIn },
    { provide: SHAREPOINT_PROBE, inject: [ADAPTERS], useFactory: (a: SharePointAdapters) => a.probe },
    CheckSharePointConnection,
    PollFolders,
    RegisterUpload,
    SharePointAdmin,
    SharePointJobsRegistration,
  ],
  exports: [SOURCE_FILES, RegisterUpload],
})
export class SharePointModule {}
