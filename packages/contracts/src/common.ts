import { isIsoDate } from '@innovo/domain';
import { z } from 'zod';

/** Calendar date without time, `YYYY-MM-DD` (docs/api/conventions.md section 5). */
export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
  .refine(isIsoDate, 'Not a real calendar date');

/** Calendar month, `YYYY-MM`. */
export const IsoMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

/** Point in time, ISO 8601 UTC (`2026-09-30T08:15:00.000Z`). */
export const IsoDateTimeSchema = z.iso.datetime();

/**
 * Size limits of everything a client can write (security review M2): every request string and array is bounded, so a
 * body can never be arbitrarily large. The backend enforces the same numbers (they come from here).
 */
export const MAX_SHORT_TEXT = 200;
export const MAX_LONG_TEXT = 2000;
/** Longest id list in a request body (project members, user projects). */
export const MAX_ID_LIST = 500;
/** Longest list of filter values or codes in a request or query. */
export const MAX_FILTER_VALUES = 100;

/** Short free text (names, titles, references). */
export const ShortTextSchema = z.string().max(MAX_SHORT_TEXT);
/** Long free text (reasons, comments, suggestions). */
export const LongTextSchema = z.string().max(MAX_LONG_TEXT);

/** Opaque identifier (UUID in the backend). */
export const IdSchema = z.string().min(1).max(100);

/** Project code value (discipline, building, status), e.g. `STR`, `B2`, `UR`. */
export const CodeSchema = z.string().min(1).max(40);

/** An id list in a request body. */
export const IdListSchema = z.array(IdSchema).max(MAX_ID_LIST);

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** `page` and `pageSize` of every list endpoint. */
export const PageParamsSchema = z.object({
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
});

export type PageParams = z.infer<typeof PageParamsSchema>;

/** Envelope of every paginated list: `{ items, page, pageSize, total, totalPages }`. */
export function pageOf<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
    totalPages: z.number().int().min(0),
  });
}

/** Envelope of a small unpaginated list. */
export function listOf<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item) });
}

export const SortDirectionSchema = z.enum(['asc', 'desc']);
export type SortDirection = z.infer<typeof SortDirectionSchema>;
