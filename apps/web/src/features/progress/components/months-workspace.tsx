import { Button } from '@innovo/ui';
import type { MonthStatus } from '@innovo/contracts';
import { useCan } from '@/shared/session';
import type { ProgressUrl } from '../hooks/use-progress-state';
import { notClosedCount } from '../lib/month-state';
import { progressMessages as text } from '../messages';
import { MonthChart } from './month-chart';
import { MonthDetail, MonthHead } from './month-detail';
import type { DialogRequest } from './month-dialog';
import { MonthPicker } from './month-picker';
import { MonthsList } from './months-list';

interface MonthsWorkspaceProps {
  projectId: string;
  projectCode: string;
  months: readonly MonthStatus[];
  /** The month on screen (the URL's, else the current one). */
  shown: string | null;
  url: ProgressUrl;
  onRequest: (request: DialogRequest) => void;
  /** The month an admin has just closed or re-closed (its seal is stamped on the axis). */
  sealed?: string | null;
}

/** The admin reminder as one line of the page header (v4 14.3: the banner becomes a header line), with its pill. */
function ClosedReminder({ count, onShow }: { count: number; onShow: () => void }) {
  if (count === 0) return null;
  return (
    <div
      role="status"
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-muted"
    >
      <p className="min-w-0">{text.months.reminder(count)}</p>
      <Button size="sm" variant="secondary" onClick={onShow}>
        {text.months.reminderAction}
      </Button>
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

interface PickerInput extends Pick<MonthsWorkspaceProps, 'months' | 'shown' | 'url' | 'onRequest'> {
  canClose: boolean;
  canReclose: boolean;
}

/** The selector's props: choosing a month clears the comparison and version; Close / Re-close open the dialog. */
function pickerProps({ months, shown, url, canClose, canReclose, onRequest }: PickerInput) {
  return {
    months,
    selected: shown,
    onSelect: (m: string) => url.set({ month: m, compare: null, version: null }),
    canClose,
    canReclose,
    onClose: (m: string) => onRequest({ kind: 'close', month: m }),
    onReclose: (m: string) => onRequest({ kind: 'reclose', month: m }),
  };
}

function showFirstUnclosed(months: readonly MonthStatus[], url: ProgressUrl) {
  const first = [...months].reverse().find((m) => m.state === 'NOT_CLOSED');
  if (first) url.set({ month: first.month, compare: null, version: null });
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
function MonthView({ projectId, projectCode, months, shown, url, onRequest, sealed = null, month, canClose, onSelect }: MonthViewProps) {
  const onClose = (m: string) => onRequest({ kind: 'close', month: m });
  const shared = { projectId, logType: url.logType, version: url.version, canClose, onClose };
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
  const { months, shown, url, onRequest } = props;
  const canClose = useCan('snapshot:close');
  const canReclose = useCan('snapshot:reclose');
  const month = months.find((m) => m.month === shown);
  const picker = pickerProps({ months, shown, url, canClose, canReclose, onRequest });
  if (months.length === 0) return <MonthsList {...picker} />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <MonthPicker {...picker} current={month} />
        {canClose && <ClosedReminder count={notClosedCount(months)} onShow={() => showFirstUnclosed(months, url)} />}
        <MonthCaption month={month} months={months} />
      </div>
      <MonthView {...props} month={month} canClose={canClose} onSelect={picker.onSelect} />
    </div>
  );
}
