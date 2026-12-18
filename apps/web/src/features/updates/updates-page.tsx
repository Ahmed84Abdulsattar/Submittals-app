'use client';

import type { LogType } from '@innovo/contracts';
import { Tabs } from '@innovo/ui';
import { useProjectLogTypes, useProjectOrAll } from '@/shared/filters';
import { Refreshing } from '@/shared/navigation';
import { NoProjectState, ReportBoundary, ScreenHeader } from '@/shared/project';
import { ProjectsOverview } from './components/projects-overview';
import { ToFix } from './components/to-fix';
import { UpdatesControls } from './components/updates-controls';
import { WhatChanged } from './components/what-changed';
import { useUpdatesView } from './hooks/use-updates-view';
import { useDataChecks, usePortfolioUpdates, useUpdates } from './hooks/use-updates';
import { LOOK_ALIKE, listedIn, toFixIn } from './lib/counts';
import { askedOf } from './lib/group-view';
import type { DaysPeriod } from './lib/url-view';
import { updatesMessages as text } from './messages';

type UpdatesView = ReturnType<typeof useUpdatesView>;

/** The What changed tab: its count and its panel, from one answer. */
function useChangedTab(projectId: string, { logType, period, views, setView }: UpdatesView) {
  const view = views.changed;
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
function useFixTab(projectId: string, { logType, views, setView }: UpdatesView) {
  const view = views.fix;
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

function OneProject({ projectId, view }: { projectId: string; view: UpdatesView }) {
  const tabs = [useChangedTab(projectId, view), useFixTab(projectId, view)];
  return <Tabs label={text.tabs} items={tabs} value={view.tab} onValueChange={view.selectTab} />;
}

/**
 * Updates `/updates` (docs/05 section 18): what the Excel files changed in one log. Every project in numbers, and for a
 * chosen one the rows themselves (the consultant's answers, what was sent, what became overdue) with the mistakes to put
 * right in the Excel.
 */
export function UpdatesPage() {
  const choice = useProjectOrAll();
  const { projectId } = choice;
  const view = useUpdatesView(projectId);
  const { logType, period, periods, days } = view;
  const logTypes = useProjectLogTypes(projectId, logType, view.setLogType);
  const project = choice.projects.find((p) => p.id === projectId);
  const none = choice.projects.length === 0;
  return (
    <div className="space-y-6">
      <ScreenHeader title={text.title} projectName={project?.name ?? text.allProjects} />
      <UpdatesControls {...{ choice, logType, logTypes, period, periods }} onProject={view.selectProject} onLogType={view.setLogType} onPeriod={view.setPeriod} />
      <ReportBoundary isLoading={choice.isLoading} error={choice.error} onRetry={choice.retry}>
        {none && <NoProjectState title={text.noProjectTitle} description={text.noProjectDescription} graphic={false} />}
        {!none && (projectId === null ? <AllProjects {...{ logType }} period={days} /> : <OneProject {...{ projectId, view }} />)}
      </ReportBoundary>
    </div>
  );
}
