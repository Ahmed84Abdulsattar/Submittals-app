import { z } from 'zod';
import { ShortTextSchema } from './common';
import { IssueTypeSchema } from './issue';
import { queryFromParams, type QueryShape } from './query-string';

/**
 * GET /issues/by-category (ADR-0023): how many issues each category has, open and closed, over the WHOLE sheet (not a page
 * of it, and whatever the list is filtered to). Company-wide like the issues themselves (D46).
 */
export const IssueCategoryQuerySchema = z.strictObject({ type: IssueTypeSchema.default('IMPACT') });

const count = z.number().int().min(0);

export const IssueCategoryGroupSchema = z.object({
  /** The most frequent spelling; null = the issues without a category. */
  category: ShortTextSchema.nullable(),
  /** OPEN and REOPENED. */
  open: count,
  closed: count,
  total: count,
});

export const IssueCategoryListSchema = z.object({
  type: IssueTypeSchema,
  /** Largest first, the issues without a category last. */
  items: z.array(IssueCategoryGroupSchema),
});

/** `type` is one sheet here, not a list as in GET /issues. */
const SHAPE: QueryShape = { listKeys: [], numberKeys: [], sortKey: 'sort' };

export const issueCategoryQueryFromParams = (params: URLSearchParams) =>
  queryFromParams(params, SHAPE, IssueCategoryQuerySchema);

export type IssueCategoryQuery = z.infer<typeof IssueCategoryQuerySchema>;
export type IssueCategoryGroup = z.infer<typeof IssueCategoryGroupSchema>;
export type IssueCategoryList = z.infer<typeof IssueCategoryListSchema>;
