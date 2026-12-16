import {
  SubcontractorDirectorySchema,
  SubcontractorLogsSchema,
  SubcontractorProfileSchema,
} from '../subcontractor';
import { SubcontractorLogsQuerySchema, SubcontractorQuerySchema } from '../submittal-query';
import {
  CreateSubcontractorMergeSchema,
  SubcontractorMergeListSchema,
  SubcontractorMergeSchema,
  UndoSubcontractorMergeSchema,
} from '../subcontractor-merge';
import type { Endpoint } from './types';

export const SUBCONTRACTORS_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/portfolio/subcontractors',
    tag: 'Subcontractors',
    summary: 'Subcontractors across the visible projects, one log type (D42)',
    access: 'kpis:read',
    query: SubcontractorQuerySchema,
    response: SubcontractorDirectorySchema,
    // D68: the concurrency cap of the heavy portfolio routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: '/portfolio/subcontractors/{subcontractorKey}',
    tag: 'Subcontractors',
    summary: 'One subcontractor: KPIs per project and monthly history, one log type (D42)',
    access: 'kpis:read',
    query: SubcontractorQuerySchema,
    response: SubcontractorProfileSchema,
    // D68: the concurrency cap of the heavy portfolio routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: '/portfolio/subcontractors/{subcontractorKey}/logs',
    tag: 'Subcontractors',
    summary: 'One subcontractor: Shop Drawings, Materials and As Built side by side, never added together',
    access: 'kpis:read',
    query: SubcontractorLogsQuerySchema,
    response: SubcontractorLogsSchema,
    // D68: the concurrency cap of the heavy portfolio routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: '/subcontractor-merges',
    tag: 'Subcontractors',
    summary: 'Subcontractor names merged by hand, newest first (admin)',
    access: 'subcontractors:merge',
    response: SubcontractorMergeListSchema,
  },
  {
    method: 'post',
    path: '/subcontractor-merges',
    tag: 'Subcontractors',
    summary: 'Count one subcontractor name as another (admin, with a reason); the Excel values stay',
    access: 'subcontractors:merge',
    body: CreateSubcontractorMergeSchema,
    response: SubcontractorMergeSchema,
    status: 201,
    problems: ['CONFLICT'],
  },
  {
    method: 'post',
    path: '/subcontractor-merges/{mergeId}/undo',
    tag: 'Subcontractors',
    summary: 'Undo a merge (admin, with a reason): both names count on their own again',
    access: 'subcontractors:merge',
    body: UndoSubcontractorMergeSchema,
    status: 204,
  },
];
