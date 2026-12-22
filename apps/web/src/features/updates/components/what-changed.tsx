import { STATUS_CODES, type ProjectUpdates, type UpdateGroupId, type UpdateItem } from '@innovo/contracts';
import { EmptyState, StatusChip, formatDate, formatDateTime, type Column } from '@innovo/ui';
import { updatesMessages as text } from '../messages';
import { firstPageOf, placeIn, type GroupView } from '../lib/group-view';
import { GroupList, rowColumns } from './group-list';
import { KindPicker, MASTER_DETAIL } from './kind-picker';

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
  const change: Column<UpdateItem> = { id: 'change', header: text.columns.change, width: '15rem', cell: (r) => <Change group={group} item={r} /> };
  return [...rowColumns<UpdateItem>(), ...(PLAIN.includes(group) ? [] : [change])];
}

interface WhatChangedProps {
  data: ProjectUpdates;
  projectId: string;
  view: GroupView<UpdateGroupId>;
  onView: (view: GroupView<UpdateGroupId>) => void;
  busy: boolean;
}

/** The kinds of change with their counts, and the rows of the chosen one. */
export function WhatChanged({ data, projectId, view, onView, busy }: WhatChangedProps) {
  if (data.lastFile === null) return <EmptyState title={text.changed.emptyLog} description={text.changed.emptyLogHint} graphic={false} />;
  const group = data.groups.find((g) => g.id === view.id) ?? data.groups[0];
  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted wrap-anywhere">{text.changed.file(data.lastFile.name, formatDateTime(data.lastFile.readAt))}</p>
      {group === undefined ? (
        <EmptyState title={text.changed.empty} description={text.changed.emptyHint} graphic={false} />
      ) : (
        <div className={MASTER_DETAIL}>
          <KindPicker
            label={text.kinds.changed}
            kinds={data.groups.map(({ id, count }) => ({ id, count, label: text.groups[id] }))}
            chosen={group.id}
            onChoose={(id) => onView(firstPageOf(id))}
          />
          <div className="min-w-0">
            <GroupList
              key={`${projectId}:${data.logType}:${data.period}:${group.id}`}
              title={text.groups[group.id]}
              columns={columnsOf(group.id)}
              {...{ group, busy, projectId, logType: data.logType }}
              {...placeIn(view, group.id, onView)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
