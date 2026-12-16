import { IssueCategoryListSchema, IssueCategoryQuerySchema } from '../issue-categories';
import type { Endpoint } from './types';

export const ISSUE_CATEGORIES_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/issues/by-category',
    tag: 'Issues',
    summary: 'Open and closed issues per category of one sheet, the Impact Log when none is named (ADR-0023)',
    access: 'issues:read',
    query: IssueCategoryQuerySchema,
    response: IssueCategoryListSchema,
  },
];
