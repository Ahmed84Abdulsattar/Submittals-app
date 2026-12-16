import { STATUS_CODES, type ProjectUpdates, type UpdateGroupId, type UpdateItem } from '@innovo/contracts';
import { EmptyState, StatusChip, type Column } from '@innovo/ui';
import { formatDate, formatSavedAt } from '@/shared/kpi';
import { updatesMessages as text } from '../messages';
import { RowGroup, rowColumns } from './row-group';

const DATED: readonly UpdateGroupId[] = ['SUBMITTED', 'PLAN_MOVED'];
/** Groups whose name says everything: no Change column. */
const PLAIN: readonly UpdateGroupId[] = ['OTHER', 'REMOVED'];

type Value = UpdateItem['after'];

const isStatus = (value: Value): value is string => typeof value === 'string' && (STATUS_CODES as readonly string[]).includes(value);

/** A status is the same coloured letter chip as in the Register (never a bare letter); a date is written out. */
function Shown({ group, value }: { group: UpdateGroupId; value: Value }) {
  if (isStatus(value)) return <StatusChip code={value} size="sm" />;
  return <>{DATED.includes(group) && typeof value === 'string' ? formatDate(value) : String(value ?? '–')}</>;
}

/** The arrow between two chips, read out as "changed to". */
function Arrow() {
  return (
    <>
      <span aria-hidden="true">→</span>
      <span className="sr-only">{text.changedTo}</span>
    </>
  );
}

/** "C → B" as chips, "1 Dec 2026 → 30 Dec 2026", "5 days overdue". */
function Change({ group, item }: { group: UpdateGroupId; item: UpdateItem }) {
  const { before, after } = item;
  if (group === 'NEWLY_OVERDUE' && typeof after === 'number') return <span className="tabular-nums">{text.overdueDays(after)}</span>;
  if (before === null) return <Shown group={group} value={after} />;
  const chips = isStatus(before) || isStatus(after);
  return (
    <span className={chips ? 'inline-flex items-center gap-1.5' : 'tabular-nums'}>
      <Shown group={group} value={before} />
      {chips ? <Arrow /> : ' → '}
      <Shown group={group} value={after} />
    </span>
  );
}

function columnsOf(group: UpdateGroupId): Column<UpdateItem>[] {
  const subcontractor: Column<UpdateItem> = { id: 'subcontractor', header: text.columns.subcontractor, width: '13rem', truncate: true, cellTitle: (r) => r.subcontractor ?? undefined, cell: (r) => r.subcontractor ?? '–' };
  const change: Column<UpdateItem> = { id: 'change', header: text.columns.change, width: '15rem', cell: (r) => <Change group={group} item={r} /> };
  return [...rowColumns<UpdateItem>(), subcontractor, ...(PLAIN.includes(group) ? [] : [change])];
}

/** The rows the files touched, one list per kind of change; the first one is open. */
export function WhatChanged({ data, projectId }: { data: ProjectUpdates; projectId: string }) {
  if (data.lastFile === null) return <EmptyState title={text.changed.emptyLog} description={text.changed.emptyLogHint} graphic={false} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-fg-muted">{text.changed.file(data.lastFile.name, formatSavedAt(data.lastFile.readAt))}</p>
      {data.groups.length === 0 && <EmptyState title={text.changed.empty} description={text.changed.emptyHint} graphic={false} />}
      {data.groups.map((group, i) => (
        <RowGroup
          key={`${data.logType}:${data.period}:${group.id}`}
          title={text.groups[group.id]}
          count={group.count}
          rows={group.items}
          columns={columnsOf(group.id)}
          defaultOpen={i === 0}
          {...{ projectId, logType: data.logType }}
        />
      ))}
    </div>
  );
}
