import Link from 'next/link';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { lastConfirmDayOf } from '@innovo/domain';
import { Icon, Tag, cx, formatDate, formatMonth } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { monthEndHref } from '@/shared/navigation';
import { monthEndMessages } from './messages';
import { isLate } from './waiting-months';
import { useToday } from '@/shared/session';

const m = monthEndMessages.waiting;

/** What happens to the month if nobody confirms it; nothing for a month that simply waits. */
function Deadline({ on }: { on: string | null }) {
  const today = useToday();
  if (on === null) return null;
  if (isLate(on, today)) return <Tag tone="rejected" icon="alert" description={m.lateHint}>{m.late}</Tag>;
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
          'ui-focus ui-tint group flex cursor-pointer items-center gap-2 rounded-md border-s-4 px-3 py-2 text-fg no-underline focus-visible:-outline-offset-2 hover:bg-(--row-hover-fill) active:bg-tint-press',
          current ? 'border-s-primary bg-selected shadow-[inset_0_0_0_1px_var(--color-primary)]' : 'border-s-transparent hover:border-s-(--row-indicator)',
        )}
      >
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block text-sm font-semibold wrap-anywhere">{`${project.code} · ${project.name}`}</span>
          <span className="block text-xs text-fg-muted">{`${formatMonth(month)} · ${logTypes.map(logTypeLabel).join(', ')}`}</span>
          <Deadline on={autoFreezeOn} />
        </span>
        <Icon name="chevron-right" size={16} className="shrink-0 opacity-40 group-hover:opacity-100 group-focus-visible:opacity-100" />
      </Link>
    </li>
  );
}
