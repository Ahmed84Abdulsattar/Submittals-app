'use client';

import { PageHeader } from '@innovo/ui';
import { useProjectOrAll } from '@/shared/filters';
import { Refreshing } from '@/shared/navigation';
import { ProjectNeededState, ReportBoundary } from '@/shared/project';
import { MonthDialog } from './components/month-dialog';
import { MonthsWorkspace } from './components/months-workspace';
import { useMonthActions } from './hooks/use-month-actions';
import { useProgressMonths } from './hooks/use-progress';
import { useProgressState } from './hooks/use-progress-state';
import { defaultMonth } from './lib/month-state';
import { progressMessages as text } from './messages';

/**
 * Progress `/progress`: the months of one project and log (closed ones from their frozen month-end report, the current month
 * "live", ended months "not closed"), the chosen month's report, and the admin-only Close month / Re-close.
 */
export function ProgressPage() {
  // The project of the scope bar; with All projects the page asks for one (ADR-0026).
  const choice = useProjectOrAll();
  const picked = useProgressState();
  const { projectId } = choice;
  const project = choice.projects.find((p) => p.id === projectId);
  const { logType, months, loading, refreshing } = useProgressMonths(projectId, picked.logType);
  const url = { ...picked, logType };
  const actions = useMonthActions(projectId ?? '', logType, (month) => url.set({ month, compare: null, version: null }));
  const list = months.data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={text.title} />
      <ReportBoundary
        isLoading={choice.isLoading || loading}
        error={choice.error ?? months.error}
        onRetry={months.error ? months.retry : choice.retry}
      >
        {projectId === null || project === undefined ? (
          <ProjectNeededState
            hasProjects={choice.projects.length > 0}
            what={text.chooseWhat}
            title={text.noProjectTitle}
            description={text.noProjectDescription}
          />
        ) : (
          <Refreshing busy={refreshing}>
            <MonthsWorkspace
              {...{ projectId, projectCode: project.code, months: list }}
              {...{ shown: url.month ?? defaultMonth(list), url }}
              {...{ onRequest: actions.open, sealed: actions.sealed }}
            />
          </Refreshing>
        )}
      </ReportBoundary>
      <MonthDialog {...actions.dialog} />
    </div>
  );
}
