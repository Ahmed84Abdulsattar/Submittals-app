import { z } from 'zod';
import {
  FileActionPreviewSchema,
  FileActionResultSchema,
  FileDetailSchema,
  FileListQuerySchema,
  FilePageSchema,
  ReviewDecisionRequestSchema,
  ReviewDecisionResultSchema,
  ReviewRowListQuerySchema,
  ReviewRowPageSchema,
} from '../files';
import { ImportAttentionSchema } from '../import-attention';
import { ProjectAdminListSchema, ProjectSchema, UpdateProjectSchema } from '../project';
import type { Endpoint } from './types';

const F = '/files/{fileId}';

/** A file's review rows: the file is in the path, so the query has no fileId / projectId. */
const FileReviewQuerySchema = z.strictObject(
  ReviewRowListQuerySchema.omit({ fileId: true, projectId: true }).shape,
);

/** Import area v2 (D32 to D35): files, rows to review, admin projects, the Import hub. Admin only. */
export const FILES_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/files',
    tag: 'Files',
    summary: 'Every uploaded or synced file of the projects the caller may see, newest first',
    access: 'sync:manage',
    query: FileListQuerySchema,
    response: FilePageSchema,
  },
  {
    method: 'get',
    path: F,
    tag: 'Files',
    summary: 'One file: summary, import history, allowed actions',
    access: 'sync:manage',
    response: FileDetailSchema,
  },
  {
    method: 'get',
    path: `${F}/undo/preview`,
    tag: 'Files',
    summary: 'What "Undo import" would do, in plain English',
    access: 'sync:manage',
    response: FileActionPreviewSchema,
  },
  {
    method: 'post',
    path: `${F}/undo`,
    tag: 'Files',
    summary: 'Undo an In use file; the previous file is used again. 409 FILE_ACTION_NOT_ALLOWED',
    access: 'sync:manage',
    response: FileActionResultSchema,
  },
  {
    method: 'get',
    path: `${F}/reuse/preview`,
    tag: 'Files',
    summary: 'What "Use this file again" would do',
    access: 'sync:manage',
    response: FileActionPreviewSchema,
  },
  {
    method: 'post',
    path: `${F}/reuse`,
    tag: 'Files',
    summary: 'Make a Replaced or Undone file In use again. 409 FILE_ACTION_NOT_ALLOWED',
    access: 'sync:manage',
    response: FileActionResultSchema,
  },
  {
    method: 'get',
    path: `${F}/delete/preview`,
    tag: 'Files',
    summary: 'What deleting the file would do',
    access: 'sync:manage',
    response: FileActionPreviewSchema,
  },
  {
    method: 'delete',
    path: F,
    tag: 'Files',
    summary:
      'Delete the file and its submittals for good (the previous file is used again when it was In use)',
    access: 'sync:manage',
    response: FileActionResultSchema,
  },
  {
    method: 'get',
    path: `${F}/review-rows`,
    tag: 'Files',
    summary: 'Rows of one file held for review',
    access: 'sync:manage',
    query: FileReviewQuerySchema,
    response: ReviewRowPageSchema,
  },
  {
    method: 'get',
    path: '/review-rows',
    tag: 'Files',
    summary: 'Rows held for review across files, with counts',
    access: 'sync:manage',
    query: ReviewRowListQuerySchema,
    response: ReviewRowPageSchema,
  },
  {
    method: 'post',
    path: '/review-rows/decisions',
    tag: 'Files',
    summary: 'Accept or reject rows (ids, or every pending row of one file)',
    access: 'sync:manage',
    body: ReviewDecisionRequestSchema,
    response: ReviewDecisionResultSchema,
  },
  {
    method: 'get',
    path: '/imports/attention',
    tag: 'Files',
    summary: 'The Import hub: waiting syncs, rows to review, the last five files',
    access: 'sync:manage',
    response: ImportAttentionSchema,
  },
  {
    method: 'get',
    path: '/admin/projects',
    tag: 'Projects',
    summary:
      'Admin table of every project (Active, Pending, Archived) with files, rows to review and members',
    access: 'projects:approve',
    response: ProjectAdminListSchema,
  },
  {
    method: 'patch',
    path: '/projects/{projectId}',
    tag: 'Projects',
    summary: 'Edit name, review days, rejection target; activate or archive',
    access: 'projects:approve',
    body: UpdateProjectSchema,
    response: ProjectSchema,
  },
];
