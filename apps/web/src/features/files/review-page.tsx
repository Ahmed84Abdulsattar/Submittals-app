'use client';

import Link from 'next/link';
import { Icon, PageHeader, Skeleton, cx, formatTimeZone, linkClass } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { ReviewRows } from './components/review-rows';
import { filesMessages, reviewMessages as m } from './messages';

/** `/import/review`: rows held for review across every file (D33), the target of the Import hub's attention link. */
export function ReviewPage() {
  const { can, isLoading } = usePermissions();
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (!can('sync:manage')) return <p role="alert">{filesMessages.noAccess}</p>;
  return (
    <div className="space-y-6">
      <Link href="/import/files" className={cx(linkClass, 'self-start before:hidden')}>
        <Icon name="chevron-left" size={16} className="ui-nudge-start" />
        {m.allFiles}
      </Link>
      <PageHeader title={m.pageTitle} subtitle={`${m.pageSubtitle} ${formatTimeZone()}.`} />
      <ReviewRows title={null} />
    </div>
  );
}
