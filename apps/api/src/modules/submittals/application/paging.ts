import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, type PageParams } from '@innovo/contracts';

/** The window of a page (docs/api/conventions.md section 3): page 1 and 50 per page by default, at most 200. */
export interface PageWindow {
  readonly page: number;
  readonly pageSize: number;
  readonly skip: number;
  readonly take: number;
}

export function pageWindow(params: PageParams = {}): PageWindow {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, params.pageSize ?? DEFAULT_PAGE_SIZE));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/** The `{ items, page, pageSize, total, totalPages }` envelope. A page past the end is empty, not an error. */
export function pageOf<T>(items: T[], total: number, window: PageWindow) {
  return {
    items,
    page: window.page,
    pageSize: window.pageSize,
    total,
    totalPages: Math.ceil(total / window.pageSize),
  };
}

/** Pages an already loaded list. */
export function slicePage<T>(all: readonly T[], window: PageWindow) {
  return pageOf(all.slice(window.skip, window.skip + window.take), all.length, window);
}
