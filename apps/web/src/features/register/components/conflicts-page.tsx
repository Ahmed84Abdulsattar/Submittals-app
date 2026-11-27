'use client';

import { EmptyState, ErrorState, Skeleton, formatTimeZone, linkClass } from '@innovo/ui';
import Link from 'next/link';
import { useState } from 'react';
import { ReportBoundary, ScreenHeader } from '@/shared/project';
import { useRegisterProject } from '../hooks/use-register-project';
import { useRegisterAccess } from '../hooks/use-access';
import { useCorrectionConflicts } from '../hooks/use-corrections';
import { registerMessages } from '../messages';
import { ConflictDialog, type Decision } from './conflict-dialog';
import { ConflictsTable } from './conflicts-table';
import { busyMessageOf } from '@/shared/api';

const text = registerMessages.conflicts;

function ConflictsContent({ projectId }: { projectId: string }) {
  const access = useRegisterAccess();
  const allowed = access.has('submittal:correct');
  const { data, isPending, isError, error, refetch } = useCorrectionConflicts(projectId, allowed);
  const [deciding, setDeciding] = useState<Decision | null>(null);

  if (!access.ready) return <Skeleton className="h-48 w-full" />;
  if (!allowed) return <EmptyState title={text.forbiddenTitle} description={text.forbiddenDescription} />;
  if (isError) return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error) ?? text.loadFailedMessage} onRetry={() => void refetch()} />;
  if (isPending) return <Skeleton className="h-48 w-full" />;
  if (data.items.length === 0) return <EmptyState title={text.emptyTitle} description={text.emptyDescription} />;
  return (
    <div className="flex flex-col gap-4">
      {!access.correctionsEnabled && <p role="status" className="text-sm font-medium">{text.switchedOff}</p>}
      <ConflictsTable conflicts={data.items} canResolve={access.correctionsEnabled} onDecide={setDeciding} />
      {deciding && <ConflictDialog decision={deciding} onClose={() => setDeciding(null)} />}
    </div>
  );
}

/** Corrections whose Excel value changed after a sync: the Technical Manager keeps the correction or accepts Excel. */
export function ConflictsPage() {
  const { project, isLoading, error, retry } = useRegisterProject();
  return (
    <>
      <ScreenHeader
        title={text.title}
        projectName={project?.name}
        aside={
          <Link href="/submittals" className={linkClass}>
            {text.back}
          </Link>
        }
      />
      <p className="mb-4 text-sm text-fg-muted">{text.intro(formatTimeZone())}</p>
      <ReportBoundary isLoading={isLoading} error={error} onRetry={retry}>
        {project && <ConflictsContent projectId={project.id} />}
      </ReportBoundary>
    </>
  );
}
