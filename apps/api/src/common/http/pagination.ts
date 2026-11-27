import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, type PageParams } from '@innovo/contracts';

/** The window of a page: `skip`/`take` for the repository, `page`/`pageSize` for the envelope. */
export interface PageWindow {
  readonly page: number;
  readonly pageSize: number;
  readonly skip: number;
  readonly take: number;
}

/** Applies the defaults (page 1, 50 per page) and the cap (200) of docs/api/conventions.md section 3. */
export function pageWindow(params: PageParams = {}): PageWindow {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, params.pageSize ?? DEFAULT_PAGE_SIZE));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** The list envelope `{ items, page, pageSize, total, totalPages }`. */
export function toPage<T>(items: T[], total: number, window: PageWindow): Page<T> {
  return {
    items,
    page: window.page,
    pageSize: window.pageSize,
    total,
    totalPages: Math.ceil(total / window.pageSize),
  };
}

/** Pages an already loaded list (small project lists, tests). Repositories should page in SQL instead. */
export function paginate<T>(all: readonly T[], window: PageWindow): Page<T> {
  return toPage(all.slice(window.skip, window.skip + window.take), all.length, window);
}

export interface SortTerm {
  readonly column: string;
  readonly direction: 'asc' | 'desc';
}

/**
 * Turns the contract's `{ field, direction }` into repository sort terms. Only fields in `columns` exist (the contract
 * already limits them); a stable `tieBreaker` column keeps pages from overlapping.
 */
export function sortTerms<F extends string>(
  sort: { field: F; direction: 'asc' | 'desc' } | undefined,
  columns: Readonly<Record<F, string>>,
  fallback: SortTerm,
  tieBreaker: SortTerm = { column: 'id', direction: 'asc' },
): SortTerm[] {
  const first: SortTerm = sort
    ? { column: columns[sort.field], direction: sort.direction }
    : fallback;
  return first.column === tieBreaker.column ? [first] : [first, tieBreaker];
}
