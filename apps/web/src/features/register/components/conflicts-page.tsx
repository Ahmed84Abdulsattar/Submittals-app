'use client';

import type { Correction } from '@innovo/contracts';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton, Tabs, formatTimeZone } from '@innovo/ui';
import { useEffect, useState } from 'react';
import { ProjectSelect, filterMessages, useProjectOptions } from '@/shared/filters';
import { NoProjectState, ReportBoundary } from '@/shared/project';
import { busyMessageOf } from '@/shared/api';
import { TrailLink, hereCrumb, navCrumb } from '@/shared/layout';
import { registerHref } from '@/shared/navigation';
import { useRegisterAccess } from '../hooks/use-access';
import { useCorrectionList } from '../hooks/use-corrections';
import { CORRECTION_TABS, TAB_STATUS, useCorrectionsView, type CorrectionTab } from '../hooks/use-corrections-view';
import { registerMessages } from '../messages';
import { ConflictDialog, type Decision } from './conflict-dialog';
import { ConflictsTable } from './conflicts-table';
import { CorrectionsExport } from './export/corrections-export';
import { HistoryTable, InForceTable } from './corrections-tables';
import { WithdrawDialog } from './withdraw-dialog';
import { LIST_PAGE_SIZE } from '@/shared/lists';

const text = registerMessages.corrections;
const conflictText = registerMessages.conflicts;

interface ListProps {
  tab: CorrectionTab;
  /** null: every visible active project. */
  projectId: string | null;
  page: number;
  onPage: (page: number) => void;
  codeOf: (projectId: string) => string;
}

const emptyOf = (tab: CorrectionTab) =>
  tab === 'conflicts' ? { title: conflictText.emptyTitle, description: conflictText.emptyDescription } : text.empty[tab];

/** One page of one list, with what its reader may do: decide a conflict, or withdraw a correction in force. */
function CorrectionList({ tab, projectId, page, onPage, codeOf }: ListProps) {
  const access = useRegisterAccess();
  const list = useCorrectionList(projectId, { status: TAB_STATUS[tab], page, pageSize: LIST_PAGE_SIZE });
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const [withdrawing, setWithdrawing] = useState<Correction | null>(null);
  // The last row of the last page was decided: the page before it is the last one now.
  const lastPage = Math.max(1, list.data?.totalPages ?? page);
  useEffect(() => {
    if (page > lastPage) onPage(lastPage);
  }, [page, lastPage, onPage]);
  if (list.isError) {
    const title = tab === 'conflicts' ? conflictText.loadFailedTitle : text.loadFailedTitle;
    return <ErrorState title={title} message={busyMessageOf(list.error) ?? text.loadFailedMessage} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending) return <Skeleton className="h-48 w-full" />;
  const { items, total } = list.data;
  if (total === 0) return <EmptyState graphic={false} {...emptyOf(tab)} />;
  const shared = {
    codeOf: projectId === null ? codeOf : null,
    pagination: total > LIST_PAGE_SIZE ? { page, pageSize: LIST_PAGE_SIZE, total, onPageChange: onPage } : undefined,
  };
  return (
    <>
      {tab === 'conflicts' && !access.correctionsEnabled && <p role="status" className="mb-4 text-sm font-medium">{conflictText.switchedOff}</p>}
      <Card flush>
        {tab === 'conflicts' && <ConflictsTable conflicts={items} canResolve={access.correctionsEnabled} onDecide={setDeciding} {...shared} />}
        {tab === 'inForce' && <InForceTable items={items} onWithdraw={access.canCorrect ? setWithdrawing : null} {...shared} />}
        {tab === 'history' && <HistoryTable items={items} {...shared} />}
      </Card>
      {deciding && <ConflictDialog decision={deciding} onClose={() => setDeciding(null)} />}
      {withdrawing && <WithdrawDialog correction={withdrawing} onClose={() => setWithdrawing(null)} />}
    </>
  );
}

const introOf = (tab: CorrectionTab): string => (tab === 'conflicts' ? conflictText.intro(formatTimeZone()) : text.intro[tab](formatTimeZone()));

/** What the list holds, then the list; the conflicts are the Technical Manager's to see and decide. */
function CorrectionsPanel(props: ListProps) {
  const access = useRegisterAccess();
  if (props.tab === 'conflicts' && !access.has('submittal:correct'))
    return <EmptyState graphic={false} title={conflictText.forbiddenTitle} description={conflictText.forbiddenDescription} />;
  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-fg-muted">{introOf(props.tab)}</p>
      <CorrectionList key={`${props.projectId}-${props.tab}`} {...props} />
    </>
  );
}

function CorrectionsContent({ projects }: { projects: ReturnType<typeof useProjectOptions> }) {
  const access = useRegisterAccess();
  const view = useCorrectionsView();
  if (!access.ready) return <Skeleton className="h-48 w-full" />;
  const decides = access.has('submittal:correct');
  const tab = view.tab ?? (decides ? 'conflicts' : 'inForce');
  // Only who decides conflicts is offered their list; a link to it still says why it is closed.
  const tabs = CORRECTION_TABS.filter((id) => id !== 'conflicts' || decides || tab === 'conflicts');
  const projectId = projects.projects.some((p) => p.id === view.projectId) ? view.projectId : null;
  const list: ListProps = { tab, projectId, page: view.page, onPage: view.setPage, codeOf: (id) => projects.projects.find((p) => p.id === id)?.code ?? '…' };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ProjectSelect options={projects.options} value={projectId ?? ''} allLabel={filterMessages.allProjects} onChange={view.selectProject} />
        {(tab !== 'conflicts' || decides) && <CorrectionsExport projectId={projectId} tab={tab} projects={projects} />}
      </div>
      <Tabs
        label={text.tabsLabel}
        value={tab}
        onValueChange={view.selectTab}
        items={tabs.map((id) => ({ id, label: text.tabs[id], panel: <CorrectionsPanel {...list} tab={id} /> }))}
      />
    </div>
  );
}

/**
 * The Corrections page: conflicts the Technical Manager decides (keep the correction or accept Excel), the corrections
 * in force now and the closed ones, of one project or of all.
 */
export function ConflictsPage() {
  const projects = useProjectOptions(false);
  const none = !projects.isLoading && projects.error === null && projects.projects.length === 0;
  const { projectId } = useCorrectionsView();
  // "Register > Corrections": the register step opens it on the project in view here.
  const register = navCrumb('/submittals', registerHref({ projectId }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={text.title} breadcrumbs={[register, hereCrumb(text.title)]} linkComponent={TrailLink} />
      <ReportBoundary isLoading={projects.isLoading} error={projects.error} onRetry={projects.retry}>
        {none ? <NoProjectState title={registerMessages.noProjectTitle} description={registerMessages.noProjectDescription} /> : <CorrectionsContent projects={projects} />}
      </ReportBoundary>
    </div>
  );
}
