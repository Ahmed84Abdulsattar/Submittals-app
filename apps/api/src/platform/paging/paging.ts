import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, type PageParams } from '@innovo/contracts';

/**
 * Paging of list answers (docs/api/conventions.md section 3), one place for the HTTP layer and the use cases: the window
 * of a page (`skip` / `take` for a repository, `page` / `pageSize` for the envelope) and the list envelope.
 */
export interface PageWindow {
  readonly page: number;
  readonly pageSize: number;
  readonly skip: number;
  readonly take: number;
}

/** The `{ items, page, pageSize, total, totalPages }` envelope. A page past the end is empty, not an error. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Applies the defaults (page 1, 50 per page) and the cap (200). */
export function pageWindow(params: PageParams = {}): PageWindow {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, params.pageSize ?? DEFAULT_PAGE_SIZE));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/** The envelope of one page of `total` items. */
export function pageOf<T>(items: T[], total: number, window: PageWindow): Page<T> {
  return {
    items,
    page: window.page,
    pageSize: window.pageSize,
    total,
    totalPages: Math.ceil(total / window.pageSize),
  };
}

/** Pages an already loaded list (small lists). Large ones are paged in SQL instead. */
export function slicePage<T>(all: readonly T[], window: PageWindow): Page<T> {
  return pageOf(all.slice(window.skip, window.skip + window.take), all.length, window);
}
