import Link from 'next/link';
import { linkClass } from '@innovo/ui';
import type { MonthStatus } from '@innovo/contracts';
import { useCan } from '@/shared/session';
import type { ProgressUrl } from '../hooks/use-progress-state';
import { notClosedCount } from '../lib/month-state';
import { progressMessages as text } from '../messages';
import { monthEndHref } from '../month-end/month-end-link';
import { MonthChart } from './month-chart';
import { MonthDetail, MonthHead } from './month-detail';
import { MonthPicker } from './month-picker';
import { MonthsList } from './months-list';

interface MonthsWorkspaceProps {
  projectId: string;
  projectCode: string;
  months: readonly MonthStatus[];
  /** The month on screen (the URL's, else the current one). */
  shown: string | null;
  url: ProgressUrl;
  /** Asks to re-close that month (the dialog with the reason). */
  onRequest: (month: string) => void;
  /** The month an admin has just closed or re-closed (its seal is stamped on the axis). */
  sealed?: string | null;
}

/** The admin reminder as one line of the page header (v4 14.3: the banner becomes a header line), with its pill. */
function ClosedReminder({ count, href }: { count: number; href: string }) {
  if (count === 0) return null;
  return (
    <div
      role="status"
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-muted"
    >
      <p className="min-w-0">{text.months.reminder(count)}</p>
      <Link href={href} prefetch={false} className={linkClass}>
        {text.months.reminderAction}
      </Link>
    </div>
  );
}

/**
 * The page's one caption, under the month chip (audit D54: it replaces the line under the ledger and the orphan
 * "Close a month to compare" at the page end): what the figures are, and, while no month is closed, how to compare.
 */
function MonthCaption({ month, months }: { month: MonthStatus | undefined; months: readonly MonthStatus[] }) {
  if (month?.state !== 'LIVE') return null;
  const noneClosed = !months.some((m) => m.state === 'CLOSED');
  return (
    <p data-testid="month-caption" className="m-0 basis-full text-caption text-fg-muted text-pretty">
      {text.detail.liveNotice}
      {noneClosed && ` ${text.comparison.noClosed}`}
    </p>
  );
}

interface PickerInput extends Pick<MonthsWorkspaceProps, 'projectId' | 'months' | 'shown' | 'url' | 'onRequest'> {
  canClose: boolean;
  canReclose: boolean;
}

/** The selector's props: choosing a month clears the comparison and version; Re-close opens the dialog. */
function pickerProps({ projectId, months, shown, url, canClose, canReclose, onRequest }: PickerInput) {
  return {
    projectId,
    months,
    selected: shown,
    onSelect: (m: string) => url.set({ month: m, compare: null, version: null }),
    canClose,
    canReclose,
    onReclose: onRequest,
  };
}

/** The newest open month of the project on the Month-end page. */
function closeHref(projectId: string, months: readonly MonthStatus[]): string {
  return monthEndHref(projectId, months.find((m) => m.state === 'NOT_CLOSED')?.month ?? '');
}

interface MonthViewProps extends MonthsWorkspaceProps {
  month: MonthStatus | undefined;
  canClose: boolean;
  onSelect: (month: string) => void;
}

/**
 * Ledger, month axis, report: the head is not keyed (moving between months rolls the ledger's digits), the axis sits
 * outside the keyed detail (it keeps focus and its band slides when another month is picked).
 */
function MonthView({ projectId, projectCode, months, shown, url, sealed = null, month, canClose, onSelect }: MonthViewProps) {
  const shared = { projectId, logType: url.logType, version: url.version, canClose };
  return (
    <>
      {month && <MonthHead {...shared} month={month} sealing={sealed === month.month} />}
      <MonthChart projectId={projectId} logType={url.logType} statuses={months} selected={shown} onSelect={onSelect} sealed={sealed} />
      {month && (
        <MonthDetail
          // Keyed by month only: a log switch (picked, or forced by a project switch) keeps the detail mounted so the
          // previous log's figures stay on screen, dimmed, until the new ones arrive (D55), instead of a skeleton.
          key={month.month}
          {...shared}
          projectCode={projectCode}
          month={month}
          otherClosed={months.filter((m) => m.state === 'CLOSED' && m.month !== month.month)}
          compare={url.compare}
          onVersion={(version) => url.set({ version })}
          onCompare={(compare) => url.set({ compare })}
        />
      )}
    </>
  );
}

/** The month list and the report of the chosen month, with the admin reminder for ended months nobody has closed. */
export function MonthsWorkspace(props: MonthsWorkspaceProps) {
  const { projectId, months, shown, url, onRequest } = props;
  const canClose = useCan('snapshot:close');
  const canReclose = useCan('snapshot:reclose');
  const month = months.find((m) => m.month === shown);
  const picker = pickerProps({ projectId, months, shown, url, canClose, canReclose, onRequest });
  if (months.length === 0) return <MonthsList {...picker} />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <MonthPicker {...picker} current={month} />
        {canClose && <ClosedReminder count={notClosedCount(months)} href={closeHref(projectId, months)} />}
        <MonthCaption month={month} months={months} />
      </div>
      <MonthView {...props} month={month} canClose={canClose} onSelect={picker.onSelect} />
    </div>
  );
}
