import Link from 'next/link';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { lastConfirmDayOf } from '@innovo/domain';
import { Icon, Tag, cx } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { formatDate, formatMonth } from '@/shared/kpi';
import { monthEndMessages } from './messages';
import { monthEndHref } from './month-end-link';
import { isLate } from './waiting-months';

const m = monthEndMessages.waiting;

/** What happens to the month if nobody confirms it; nothing for a month that simply waits. */
function Deadline({ on }: { on: string | null }) {
  if (on === null) return null;
  if (isLate(on)) return <Tag tone="rejected" icon="alert" description={m.lateHint}>{m.late}</Tag>;
  return (
    <Tag tone="underReview" icon="clock" description={m.autoHint}>
      {m.auto(formatDate(lastConfirmDayOf(on)))}
    </Tag>
  );
}

interface WaitingRowProps {
  item: MonthAwaitingClose;
  current: boolean;
  onPick: () => void;
}

/** One project and month; the whole row is the link. Hover, focus and the chosen row look as in the tables. */
export function WaitingRow({ item, current, onPick }: WaitingRowProps) {
  const { project, month, logTypes, autoFreezeOn } = item;
  return (
    <li>
      <Link
        href={monthEndHref(project.id, month)}
        scroll={false}
        aria-current={current ? 'true' : undefined}
        onClick={onPick}
        className={cx(
          'ui-focus ui-tint ui-nudge-host group flex cursor-pointer items-center gap-2 rounded-lg border-s-4 px-3 py-2 text-fg no-underline focus-visible:-outline-offset-2 hover:bg-(--row-hover-fill) active:bg-tint-press',
          current ? 'border-s-primary bg-selected shadow-[inset_0_0_0_1px_var(--color-primary)]' : 'border-s-transparent hover:border-s-(--row-indicator)',
        )}
      >
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block text-sm font-semibold wrap-anywhere">{`${project.code} · ${project.name}`}</span>
          <span className="block text-caption text-fg-muted">{`${formatMonth(month)} · ${logTypes.map(logTypeLabel).join(', ')}`}</span>
          <Deadline on={autoFreezeOn} />
        </span>
        <Icon name="chevron-right" size={16} className="ui-nudge-end shrink-0 opacity-40 group-hover:opacity-100 group-focus-visible:opacity-100" />
      </Link>
    </li>
  );
}
