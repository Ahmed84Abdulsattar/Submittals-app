import Link from 'next/link';
import { Button, EmptyState, MonthStateTag, cx, linkClass } from '@innovo/ui';
import type { MonthStatus } from '@innovo/contracts';
import { formatMonth } from '@/shared/kpi';
import { tagState } from '../lib/month-state';
import { progressMessages } from '../messages';
import { monthEndHref } from '../month-end/month-end-link';

const text = progressMessages.months;

export interface MonthsListProps {
  projectId: string;
  months: readonly MonthStatus[];
  selected: string | null;
  onSelect: (month: string) => void;
  canClose: boolean;
  canReclose: boolean;
  onReclose: (month: string) => void;
}

function Actions({ month, ...props }: { month: MonthStatus } & MonthsListProps) {
  const label = formatMonth(month.month);
  const close = month.state === 'NOT_CLOSED' && props.canClose;
  const reclose = month.state === 'CLOSED' && props.canReclose;
  if (!close && !reclose) return null;
  return (
    <div className="mt-1 flex">
      {close && (
        <Link href={monthEndHref(props.projectId, month.month)} prefetch={false} aria-label={text.closeFor(label)} className={linkClass}>
          {text.close}
        </Link>
      )}
      {reclose && (
        <Button size="sm" variant="secondary" icon="history" aria-label={text.recloseFor(label)} onClick={() => props.onReclose(month.month)}>
          {text.reclose}
        </Button>
      )}
    </div>
  );
}

function MonthRow({ month, ...props }: { month: MonthStatus } & MonthsListProps) {
  const current = props.selected === month.month;
  return (
    <li className={cx('border-b border-hair px-3 py-2 last:border-b-0', current && 'bg-subtle')}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <Button
          size="sm"
          variant="ghost"
          aria-current={current ? 'true' : undefined}
          onClick={() => props.onSelect(month.month)}
        >
          {formatMonth(month.month)}
        </Button>
        <MonthStateTag state={tagState(month)} />
      </div>
      <Actions month={month} {...props} />
    </li>
  );
}

/** The month rows: the state shows once next to its month (closed months with their version), no table columns to clip. */
export function MonthsList(props: MonthsListProps) {
  if (props.months.length === 0) {
    return <EmptyState title={text.empty} description={text.emptyDescription} graphic={false} />;
  }
  return (
    <ul aria-label={text.caption}>
      {props.months.map((m) => (
        <MonthRow key={m.month} month={m} {...props} />
      ))}
    </ul>
  );
}
