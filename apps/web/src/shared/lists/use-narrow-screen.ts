import { useMediaQuery } from '../media';

/** Below 768 px a list shows stacked cards instead of a table. */
const QUERY = '(max-width: 767px)';

/** True on phones and narrow windows (below 768 px). The server and tests without matchMedia render the table. */
export function useNarrowScreen(): boolean {
  return useMediaQuery(QUERY);
}
