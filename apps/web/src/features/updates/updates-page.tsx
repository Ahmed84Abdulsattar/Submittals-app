'use client';

import { useState } from 'react';
import type { UpdatePeriod } from '@innovo/contracts';
import { Tabs } from '@innovo/ui';
import { useProjectChoice, useProjectLogTypes, useReportFilters } from '@/shared/filters';
import { Refreshing } from '@/shared/navigation';
import { NoProjectState, ReportBoundary, ScreenHeader } from '@/shared/project';
import { ToFix } from './components/to-fix';
import { UpdatesControls } from './components/updates-controls';
import { WhatChanged } from './components/what-changed';
import { useDataChecks, useUpdates } from './hooks/use-updates';
import { updatesMessages as text } from './messages';

interface PanelProps {
  projectId: string;
}

function ChangedPanel({ projectId, updates }: PanelProps & { updates: ReturnType<typeof useUpdates> }) {
  return (
    <ReportBoundary isLoading={updates.isPending} error={updates.error} onRetry={() => void updates.refetch()}>
      {updates.data && (
        <Refreshing busy={updates.isPlaceholderData}>
          <WhatChanged data={updates.data} projectId={projectId} />
        </Refreshing>
      )}
    </ReportBoundary>
  );
}

function FixPanel({ projectId, checks }: PanelProps & { checks: ReturnType<typeof useDataChecks> }) {
  return (
    <ReportBoundary isLoading={checks.isPending} error={checks.error} onRetry={() => void checks.refetch()}>
      {checks.data && (
        <Refreshing busy={checks.isPlaceholderData}>
          <ToFix data={checks.data} projectId={projectId} />
        </Refreshing>
      )}
    </ReportBoundary>
  );
}

/**
 * Updates `/updates` (docs/05 section 18): what the Excel files changed in one log of one project (the consultant's answers,
 * what was sent, what became overdue), and the mistakes to put right in the Excel itself.
 */
export function UpdatesPage() {
  const choice = useProjectChoice();
  const { filters, setFilters } = useReportFilters();
  const [period, setPeriod] = useState<UpdatePeriod>('LATEST');
  const { projectId } = choice;
  const { logType } = filters;
  const logTypes = useProjectLogTypes(projectId, logType, (next) => setFilters({ logType: next }));
  const updates = useUpdates(projectId, logType, period);
  const checks = useDataChecks(projectId, logType);
  const project = choice.projects.find((p) => p.id === projectId);
  const changed = updates.data?.groups.reduce((sum, g) => sum + g.count, 0);
  return (
    <div className="space-y-6">
      <ScreenHeader title={text.title} projectName={project?.name} />
      <UpdatesControls {...{ choice, logType, logTypes, period }} onLogType={(next) => setFilters({ logType: next })} onPeriod={setPeriod} />
      <ReportBoundary isLoading={choice.isLoading} error={choice.error} onRetry={choice.retry}>
        {projectId === null ? (
          <NoProjectState title={text.noProjectTitle} description={text.noProjectDescription} graphic={false} />
        ) : (
          <Tabs
            label={text.tabs}
            items={[
              { id: 'changed', label: text.changed.tab, count: changed, panel: <ChangedPanel {...{ projectId, updates }} /> },
              { id: 'fix', label: text.fix.tab, count: checks.data?.rows, panel: <FixPanel {...{ projectId, checks }} /> },
            ]}
          />
        )}
      </ReportBoundary>
    </div>
  );
}
