'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon, PageHeader, Skeleton, cx, formatTimeZone, linkClass } from '@innovo/ui';
import { ControlRow, useProjectOptions } from '@/shared/filters';
import { usePermissions } from '@/shared/session';
import { ReviewRows } from './components/review-rows';
import { filesMessages, reviewMessages as m } from './messages';

/** The queue of every project, or of the one chosen. */
function Queue() {
  const projects = useProjectOptions(false);
  const [projectId, setProjectId] = useState('');
  return (
    <>
      <ControlRow
        label={m.controls}
        project={{
          value: projectId,
          options: projects.options,
          allLabel: filesMessages.filters.allProjects,
          isLoading: projects.isLoading,
          onChange: setProjectId,
        }}
      />
      <ReviewRows title={null} projectId={projectId || undefined} />
    </>
  );
}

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
      <Queue />
    </div>
  );
}
