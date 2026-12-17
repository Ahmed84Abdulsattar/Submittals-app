'use client';

import type { LogType, UpdateGroupId, UpdatePeriod } from '@innovo/contracts';
import { Tabs } from '@innovo/ui';
import { useProjectLogTypes, useProjectOrAll, useReportFilters } from '@/shared/filters';
import { Refreshing } from '@/shared/navigation';
import { NoProjectState, ReportBoundary, ScreenHeader } from '@/shared/project';
import { ProjectsOverview } from './components/projects-overview';
import { ToFix } from './components/to-fix';
import { UpdatesControls } from './components/updates-controls';
import { WhatChanged } from './components/what-changed';
import { askedOf, useGroupView } from './hooks/use-group-view';
import { usePeriod, type DaysPeriod } from './hooks/use-period';
import { useDataChecks, usePortfolioUpdates, useUpdates } from './hooks/use-updates';
import { LOOK_ALIKE, listedIn, toFixIn, type FixKind } from './lib/counts';
import { updatesMessages as text } from './messages';

/** The What changed tab: its count and its panel, from one answer. */
function useChangedTab(projectId: string, logType: LogType, period: UpdatePeriod) {
  const { view, setView } = useGroupView<UpdateGroupId>(`${projectId}|${logType}|${period}`);
  const asked = askedOf(view);
  const { data, isPending, isPlaceholderData, error, refetch } = useUpdates(projectId, { logType, period, ...asked });
  // Another page or search of the same list: only its table waits. Another project, log or period: everything does.
  const turning = asked.group !== undefined;
  const panel = (
    <ReportBoundary isLoading={isPending} error={error} onRetry={() => void refetch()}>
      {data && (
        <Refreshing busy={isPlaceholderData && !turning}>
          <WhatChanged {...{ data, projectId, view }} onView={setView} busy={isPlaceholderData && turning} />
        </Refreshing>
      )}
    </ReportBoundary>
  );
  return { id: 'changed', label: text.changed.tab, count: data && listedIn(data.groups), panel };
}

/** The To fix in the Excel tab, in the same way. */
function useFixTab(projectId: string, logType: LogType) {
  const { view, setView } = useGroupView<FixKind>(`${projectId}|${logType}`);
  const { id } = view;
  const asked = id === LOOK_ALIKE ? {} : askedOf({ ...view, id });
  const { data, isPending, isPlaceholderData, error, refetch } = useDataChecks(projectId, { logType, ...asked });
  const turning = asked.group !== undefined;
  const panel = (
    <ReportBoundary isLoading={isPending} error={error} onRetry={() => void refetch()}>
      {data && (
        <Refreshing busy={isPlaceholderData && !turning}>
          <ToFix {...{ data, projectId, view }} onView={setView} busy={isPlaceholderData && turning} />
        </Refreshing>
      )}
    </ReportBoundary>
  );
  return { id: 'fix', label: text.fix.tab, count: data && toFixIn(data), panel };
}

/** Every project in numbers. */
function AllProjects({ logType, period }: { logType: LogType; period: DaysPeriod }) {
  const { data, isPending, isPlaceholderData, error, refetch } = usePortfolioUpdates({ logType, period }, true);
  return (
    <ReportBoundary isLoading={isPending} error={error} onRetry={() => void refetch()}>
      {data && (
        <Refreshing busy={isPlaceholderData}>
          <ProjectsOverview data={data} />
        </Refreshing>
      )}
    </ReportBoundary>
  );
}

function OneProject({ projectId, logType, period }: { projectId: string; logType: LogType; period: UpdatePeriod }) {
  const tabs = [useChangedTab(projectId, logType, period), useFixTab(projectId, logType)];
  return <Tabs label={text.tabs} items={tabs} />;
}

/**
 * Updates `/updates` (docs/05 section 18): what the Excel files changed in one log. Every project in numbers, and for a
 * chosen one the rows themselves (the consultant's answers, what was sent, what became overdue) with the mistakes to put
 * right in the Excel.
 */
export function UpdatesPage() {
  const choice = useProjectOrAll();
  const { filters, setFilters } = useReportFilters();
  const { projectId } = choice;
  const { logType } = filters;
  const { period, periods, days, setPeriod } = usePeriod(projectId !== null);
  const logTypes = useProjectLogTypes(projectId, logType, (next) => setFilters({ logType: next }));
  const project = choice.projects.find((p) => p.id === projectId);
  const none = choice.projects.length === 0;
  return (
    <div className="space-y-6">
      <ScreenHeader title={text.title} projectName={project?.name ?? text.allProjects} />
      <UpdatesControls {...{ choice, logType, logTypes, period, periods }} onLogType={(next) => setFilters({ logType: next })} onPeriod={setPeriod} />
      <ReportBoundary isLoading={choice.isLoading} error={choice.error} onRetry={choice.retry}>
        {none && <NoProjectState title={text.noProjectTitle} description={text.noProjectDescription} graphic={false} />}
        {!none && (projectId === null ? <AllProjects {...{ logType }} period={days} /> : <OneProject {...{ projectId, logType, period }} />)}
      </ReportBoundary>
    </div>
  );
}
