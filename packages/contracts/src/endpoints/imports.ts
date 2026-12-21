import { z } from 'zod';
import { CommitImportSchema, UploadAnalysisSchema } from '../import-flow';
import { SyncRunSchema } from '../sync';
import type { Endpoint } from './types';

/** The analyse step has no text fields: the file is the only part. */
const AnalyseFieldsSchema = z.strictObject({});

export const IMPORTS_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'post',
    path: '/imports/analyse',
    tag: 'Sync',
    summary:
      'Analyse any .xlsx log (nothing is imported): format, log type, project, counts, skipped rows',
    access: 'sync:run',
    body: AnalyseFieldsSchema,
    multipart: true,
    response: UploadAnalysisSchema,
  },
  {
    method: 'post',
    path: '/imports/{uploadId}/commit',
    tag: 'Sync',
    summary:
      'Import an analysed upload with the edited log type / project; creates the project when missing (admin). Legacy files need legacy:import',
    access: 'sync:run',
    body: CommitImportSchema,
    response: SyncRunSchema,
    status: 202,
  },
];
