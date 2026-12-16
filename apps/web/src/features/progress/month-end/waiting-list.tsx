import Link from 'next/link';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { isAutoFreezeLate, lastConfirmDayOf } from '@innovo/domain';
import { Disclosure, Tag, cx } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { formatDate, formatMonth } from '@/shared/kpi';
import { CloseOlder } from './close-older';
import { monthEndMessages } from './messages';
import { monthEndHref } from './month-end-link';

const m = monthEndMessages.waiting;

export const isSame = (a: MonthAwaitingClose, projectId: string, month: string) =>
  a.project.id === projectId && a.month === month;

/** With the UTC date, which is never ahead of the server's business date: late is not shown too early. */
export const isLate = (autoFreezeOn: string): boolean => isAutoFreezeLate(autoFreezeOn, new Date().toISOString().slice(0, 10));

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

function Row({ item, current }: { item: MonthAwaitingClose; current: boolean }) {
  const { project, month, logTypes, autoFreezeOn } = item;
  return (
    <li>
      <Link
        href={monthEndHref(project.id, month)}
        scroll={false}
        aria-current={current ? 'true' : undefined}
        className={cx(
          'ui-focus ui-tint flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-fg no-underline hover:bg-tint-hover',
          current && 'bg-selected',
        )}
      >
        <span className="min-w-0">
          <span className="block text-sm font-medium">{`${project.code} · ${project.name}`}</span>
          <span className="block text-caption text-fg-muted">{logTypes.map(logTypeLabel).join(', ')}</span>
        </span>
        <Deadline on={autoFreezeOn} />
      </Link>
    </li>
  );
}

interface WaitingListProps {
  items: readonly MonthAwaitingClose[];
  projectId: string;
  month: string;
}

/** One month with a row per project. */
function MonthGroup({ of, items, projectId, month }: WaitingListProps & { of: string }) {
  return (
    <section aria-label={formatMonth(of)} className="space-y-1">
      <h3 className="px-3 text-caption font-semibold text-fg-muted">{formatMonth(of)}</h3>
      <ul className="list-none space-y-1 p-0">
        {items
          .filter((i) => i.month === of)
          .map((item) => (
            <Row key={item.project.id} item={item} current={isSame(item, projectId, month)} />
          ))}
      </ul>
    </section>
  );
}

/**
 * The open months, newest first. Only the newest one is spread out: months from before the app was used can be many, so
 * they wait folded (open when the chosen month is one of them).
 */
export function WaitingList(props: WaitingListProps) {
  const [newest, ...older] = [...new Set(props.items.map((i) => i.month))];
  return (
    <nav aria-label={m.heading} className="space-y-4">
      <h2 className="text-title font-semibold">{m.heading}</h2>
      {newest !== undefined && <MonthGroup {...props} of={newest} />}
      {older.length > 0 && (
        <Disclosure title={m.older(older.length)} defaultOpen={older.includes(props.month)}>
          <div className="space-y-4">
            <p className="px-3 text-caption text-fg-muted">{m.olderHint}</p>
            {older.map((each) => (
              <MonthGroup key={each} {...props} of={each} />
            ))}
          </div>
        </Disclosure>
      )}
      <CloseOlder items={props.items} projectId={props.projectId} />
    </nav>
  );
}
