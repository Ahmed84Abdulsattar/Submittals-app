import {
  CreateProjectSchema,
  ProjectDeletePreviewSchema,
  ProjectListSchema,
  ProjectMembersSchema,
  ProjectSchema,
} from '../project';
import {
  PortfolioFiltersSchema,
  PortfolioSubmittalQuerySchema,
  SubmittalFiltersSchema,
} from '../submittal-query';
import { KpiSummarySchema } from '../kpi';
import { SubmittalPageSchema } from '../submittal';
import { LogTypeQuerySchema, PortfolioCloseQueuedSchema, PortfolioSnapshotSchema } from '../snapshot';
import { FilterOptionsSchema, ReferenceListsSchema } from '../reference';
import { PortfolioUpdatesQuerySchema, PortfolioUpdatesSchema } from '../updates';
import type { Endpoint } from './types';

const P = '/projects/{projectId}';

export const PROJECTS_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/projects',
    tag: 'Projects',
    summary: 'Projects the caller may see, figures of one log type',
    access: 'projects:read',
    query: LogTypeQuerySchema,
    response: ProjectListSchema,
  },
  {
    method: 'post',
    path: '/projects',
    tag: 'Projects',
    summary: 'Create an ACTIVE project',
    access: 'projects:create',
    body: CreateProjectSchema,
    response: ProjectSchema,
    status: 201,
  },
  {
    method: 'get',
    path: '/portfolio/projects',
    tag: 'Portfolio',
    summary: 'Active projects with summaries of one log type',
    access: 'projects:read',
    query: LogTypeQuerySchema,
    response: ProjectListSchema,
  },
  {
    method: 'get',
    path: '/portfolio/filter-options',
    tag: 'Portfolio',
    summary: 'Filter options of one log type across the active projects',
    access: 'submittals:read',
    query: LogTypeQuerySchema,
    response: FilterOptionsSchema,
    // D68 / ADR-0029 Q2: the concurrency cap of the heavy portfolio routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: '/portfolio/updates',
    tag: 'Portfolio',
    summary: 'How much the Excel files changed in one log, per project',
    access: 'submittals:read',
    query: PortfolioUpdatesQuerySchema,
    response: PortfolioUpdatesSchema,
    // D68: the concurrency cap of the heavy portfolio routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: '/portfolio/kpis',
    tag: 'Portfolio',
    summary: 'Portfolio KPIs',
    access: 'kpis:read',
    query: PortfolioFiltersSchema,
    response: KpiSummarySchema,
    // D68: the concurrency cap of the heavy portfolio routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: '/portfolio/submittals',
    tag: 'Portfolio',
    summary: 'Submittals across projects',
    access: 'submittals:read',
    query: PortfolioSubmittalQuerySchema,
    response: SubmittalPageSchema,
    // D68: the concurrency cap of the heavy portfolio routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: '/portfolio/snapshots/{month}',
    tag: 'Portfolio',
    summary: 'Portfolio month-end snapshot of one log type',
    access: 'snapshot:read',
    query: LogTypeQuerySchema,
    response: PortfolioSnapshotSchema,
  },
  {
    method: 'post',
    path: '/portfolio/snapshots/{month}/close',
    tag: 'Portfolio',
    summary: 'Close a month for every project (queued: one background job per project)',
    access: 'snapshot:close',
    response: PortfolioCloseQueuedSchema,
    status: 202,
  },
  {
    method: 'get',
    path: P,
    tag: 'Projects',
    summary: 'One project',
    access: 'projects:read',
    response: ProjectSchema,
  },
  {
    method: 'get',
    path: `${P}/delete/preview`,
    tag: 'Projects',
    summary: 'What deleting the project removes for good (counts for the confirm dialog)',
    access: 'projects:delete',
    response: ProjectDeletePreviewSchema,
  },
  {
    method: 'delete',
    path: P,
    tag: 'Projects',
    summary:
      'Delete the project and everything of it for good (files, submittals, app data, snapshots). 409 PROJECT_BUSY while a sync runs',
    access: 'projects:delete',
    status: 204,
  },
  {
    method: 'put',
    path: `${P}/members`,
    tag: 'Projects',
    summary: 'Replace the project members',
    access: 'projects:approve',
    body: ProjectMembersSchema,
    response: ProjectSchema,
  },
  {
    method: 'get',
    path: `${P}/reference-lists`,
    tag: 'Reference',
    summary: 'Project reference lists',
    access: 'submittals:read',
    response: ReferenceListsSchema,
  },
  {
    method: 'get',
    path: `${P}/filter-options`,
    tag: 'Reference',
    summary: 'Filter options of one log type',
    access: 'submittals:read',
    query: LogTypeQuerySchema,
    response: FilterOptionsSchema,
    // D68 / ADR-0029: the concurrency cap of the heavy routes (503 + Retry-After).
    problems: ['SERVICE_BUSY'],
  },
  {
    method: 'get',
    path: `${P}/kpis`,
    tag: 'KPIs',
    summary: 'Project KPIs',
    access: 'kpis:read',
    query: SubmittalFiltersSchema,
    response: KpiSummarySchema,
  },
];
