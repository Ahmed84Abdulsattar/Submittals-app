'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { LogType, PortfolioUpdates } from '@innovo/contracts';
import { Icon, linkClass } from '@innovo/ui';
import { queryKeys, useApiClient } from '@/shared/api';
import { updatesHref } from '@/shared/navigation';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.recent;
/** What a reader of the home page wants to hear, in this order; everything else is on the Updates page. */
const TOLD = ['APPROVED', 'REJECTED', 'SUBMITTED', 'NEWLY_OVERDUE'] as const;

function told({ total, projects }: PortfolioUpdates): string {
  const parts = TOLD.filter((id) => total.groups[id] > 0).map((id) => text[id](total.groups[id]));
  const changed = projects.filter((p) => p.listed > 0).length;
  return text.line(parts.length > 0 ? parts.join(', ') : text.other(total.listed), changed);
}

/**
 * One line on the home page: what the Excel files brought in the last 7 days over every project, with the way to the
 * list per project. Nothing while it loads, when nothing changed, or when it cannot be read: it never holds up the page.
 */
export function RecentUpdates({ logType, ready }: { logType: LogType; ready: boolean }) {
  const client = useApiClient();
  const query = { logType, period: 'WEEK' } as const;
  // After the figures of the page: they come first.
  const { data } = useQuery({ queryKey: queryKeys.portfolioUpdates(query), queryFn: () => client.getPortfolioUpdates(query), enabled: ready });
  if (!data || data.logType !== logType || data.total.listed === 0) return null;
  return (
    <p data-testid="recent-updates" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-sm text-fg-muted">
      <Icon name="history" size={16} />
      <span className="min-w-0 text-pretty">{told(data)}</span>
      <Link href={updatesHref({ logType })} className={linkClass}>
        {text.open}
      </Link>
    </p>
  );
}
