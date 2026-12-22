'use client';

import { useState } from 'react';
import { PageHeader } from '@innovo/ui';
import { NoAccessState } from '@/shared/feedback';
import { TrailLink, hereCrumb, navCrumb } from '@/shared/layout';
import { ControlRow, useProjectOptions } from '@/shared/filters';
import { ReportBoundary } from '@/shared/project';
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

/** Reached from Import and sync's attention list, and the trail leads back there. */
const TRAIL = [navCrumb('/import'), hereCrumb(m.pageTitle)];

/** `/import/review`: rows held for review across every file (D33), the target of the Import hub's attention link. */
export function ReviewPage() {
  const { can, isLoading } = usePermissions();
  if (isLoading || !can('sync:manage')) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={m.pageTitle} breadcrumbs={TRAIL} linkComponent={TrailLink} />
        <ReportBoundary isLoading={isLoading} error={null} onRetry={() => undefined}>
          <NoAccessState title={filesMessages.noAccess.title} description={filesMessages.noAccess.description} />
        </ReportBoundary>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={m.pageTitle} breadcrumbs={TRAIL} linkComponent={TrailLink} />
      <p className="max-w-prose text-sm text-fg-muted">{m.explain}</p>
      <Queue />
    </div>
  );
}
