'use client';

import { useMediaQuery } from '@/shared/media';

/** True at the desktop breakpoint (1280 px, where the dashboard grid has 12 columns). False on the server and in jsdom. */
export function useWideScreen(): boolean {
  return useMediaQuery('(min-width: 1280px)');
}
