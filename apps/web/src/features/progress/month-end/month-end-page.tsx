'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { EmptyState, linkClass } from '@innovo/ui';
import { PROJECT_PARAM } from '@/shared/filters';
import { formatMonth } from '@/shared/kpi';
import { ReportBoundary, ScreenHeader } from '@/shared/project';
import { useCan } from '@/shared/session';
import { DraftPanel } from './draft-panel';
import { monthEndMessages as m } from './messages';
import { monthEndHref, reportHref } from './month-end-link';
import { useMonthReport, useWaitingMonths } from './use-month-report';
import { WaitingList, isSame } from './waiting-list';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

interface Selection {
  projectId: string;
  month: string;
}

/** The month the URL names, else the first one waiting (newest). */
function useSelection(items: readonly MonthAwaitingClose[]): Selection | null {
  const params = useSearchParams();
  const projectId = params.get(PROJECT_PARAM);
  const month = params.get('month');
  if (projectId !== null && month !== null && MONTH.test(month)) return { projectId, month };
  const first = items[0];
  return first === undefined ? null : { projectId: first.project.id, month: first.month };
}

interface SelectedProps extends Selection {
  items: readonly MonthAwaitingClose[];
}

/** After closing: where the report is now, and the next month that waits. */
function ClosedNotice({ title, projectId, month, items }: SelectedProps & { title: string }) {
  const next = items.find((i) => !isSame(i, projectId, month));
  return (
    <div role="status">
      <EmptyState
        title={title}
        description={m.closed.description}
        graphic={false}
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            {next && (
              <Link href={monthEndHref(next.project.id, next.month)} scroll={false} className={linkClass}>
                {m.closed.next(next.project.code, formatMonth(next.month))}
              </Link>
            )}
            <Link href={reportHref(projectId, month)} className={linkClass}>
              {m.closed.open}
            </Link>
          </div>
        }
      />
    </div>
  );
}

function Selected(props: SelectedProps) {
  const { projectId, month } = props;
  const report = useMonthReport(projectId, month);
  return (
    <ReportBoundary isLoading={report.isPending} error={report.error} onRetry={() => void report.refetch()}>
      {report.data?.state === 'DRAFT' && (
        <DraftPanel report={report.data} onClosed={() => window.scrollTo({ top: 0 })} />
      )}
      {report.data?.state === 'FROZEN' && (
        <ClosedNotice {...props} title={m.closed.title(report.data.project.code, formatMonth(month))} />
      )}
    </ReportBoundary>
  );
}

function NoAccess() {
  return (
    <EmptyState
      title={m.noAccessTitle}
      description={m.noAccessDescription}
      graphic={false}
      action={
        <Link href="/progress" className={linkClass}>
          {m.openProgress}
        </Link>
      }
    />
  );
}

/** The open months beside the chosen one; on narrow screens the list comes first. */
function Workspace({ items }: { items: readonly MonthAwaitingClose[] }) {
  const selected = useSelection(items);
  if (selected === null) return <EmptyState title={m.doneTitle} description={m.doneDescription} graphic={false} />;
  const detail = <Selected key={`${selected.projectId}:${selected.month}`} {...selected} items={items} />;
  if (items.length === 0) return detail;
  return (
    <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <WaitingList items={items} {...selected} />
      <div className="min-w-0">{detail}</div>
    </div>
  );
}

/** Month-end `/month-end` (admins): the one place where months are checked, written up and closed (ADR-0010 A4). */
export function MonthEndPage() {
  const canClose = useCan('snapshot:close');
  const waiting = useWaitingMonths(canClose);
  return (
    <div className="space-y-6">
      <ScreenHeader title={m.title} />
      {canClose ? (
        <>
          <p className="max-w-prose text-sm text-fg-muted">{m.intro}</p>
          <ReportBoundary isLoading={waiting.isPending} error={waiting.error} onRetry={() => void waiting.refetch()}>
            <Workspace items={waiting.data?.items ?? []} />
          </ReportBoundary>
        </>
      ) : (
        <NoAccess />
      )}
    </div>
  );
}
