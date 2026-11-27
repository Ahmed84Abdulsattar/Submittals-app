'use client';

import { PageEntrance } from '@innovo/ui';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/**
 * The page an entrance belongs to. D55: a project dashboard is one page for every project, so choosing another project
 * (`/projects/i128` -> `/projects/i125`, written in the browser) is a filter change, never a route change: it does not
 * remount the page or replay the entrance. Its sub-pages (settings) are pages of their own.
 */
export function entranceKeyOf(pathname: string): string {
  return /^\/projects\/[^/]+\/?$/.test(pathname) ? '/projects/[projectCode]' : pathname;
}

/**
 * The entrance conductor of the shell (v4 §14.4.2), one place for every route: the design system's `PageEntrance`,
 * remounted once per page (`entranceKeyOf`). It decides `full` (title, toolbar, primary block, surfaces by grid row,
 * table rows by `data-entrance-step`, ≤ 600 ms) or `fast` (back / forward, or a return within 30 s: a 160 ms fade),
 * then settles after 1 s so content that arrives later (data, filters, theme) never replays it. Pages without step
 * markers get the block-by-block fallback in globals.css (`.page-enter`).
 */
export function PageEnter({ children }: { children: ReactNode }) {
  const key = entranceKeyOf(usePathname());
  return (
    <PageEntrance key={key} routeKey={key} className="page-enter">
      {children}
    </PageEntrance>
  );
}
