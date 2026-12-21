import { useMediaQuery } from '../media';

const PHONE = '(max-width: 639px)';
const LAPTOP = '(max-width: 1535px)';

/** True on phones (below 640 px): the filter bar then keeps only Project and Log in the row (v2 direction 8.3). */
export function useCompactFilters(): boolean {
  return useMediaQuery(PHONE);
}

/**
 * True below 1536 px (every laptop): a row that also holds the page search has no room for the date range, which then
 * sits behind "Filters (n)", so project, log, search, Filters and the actions stay on one line at 1366 px.
 */
export function useTightFilters(): boolean {
  return useMediaQuery(LAPTOP);
}
