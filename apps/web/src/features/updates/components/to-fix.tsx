import type { DataCheckId, DataCheckItem, DataChecks } from '@innovo/contracts';
import { EmptyState, type Column } from '@innovo/ui';
import { LOOK_ALIKE, listedIn, type FixKind } from '../lib/counts';
import { firstPageOf, placeIn, type GroupView } from '../lib/group-view';
import { updatesMessages as text } from '../messages';
import { GroupList, rowColumns } from './group-list';
import { KindPicker, MASTER_DETAIL, type Kind } from './kind-picker';
import { LookAlikes } from './look-alikes';

const COLUMNS: Column<DataCheckItem>[] = [
  { id: 'excelRow', header: text.columns.excelRow, width: '6rem', cell: (r) => <span className="font-medium tabular-nums">{r.excelRow ?? '–'}</span> },
  ...rowColumns<DataCheckItem>(),
  { id: 'file', header: text.columns.file, width: '12rem', wrap: true, clamp: 2, cell: (r) => r.fileName },
];

/** The mistakes found, then the names that look alike, when there are any. */
function kindsOf({ groups, lookAlikes }: DataChecks): Kind<FixKind>[] {
  const alike: Kind<FixKind>[] = lookAlikes.length > 0 ? [{ id: LOOK_ALIKE, label: text.alike.kind, count: lookAlikes.length }] : [];
  return [...groups.map(({ id, count }) => ({ id, count, label: text.checks[id].title })), ...alike];
}

interface ToFixProps {
  data: DataChecks;
  projectId: string;
  view: GroupView<FixKind>;
  onView: (view: GroupView<FixKind>) => void;
  busy: boolean;
}

/** The rows with one mistake and what to do about it in the Excel. */
function Mistakes({ id, ...props }: ToFixProps & { id: DataCheckId }) {
  const { data, projectId, view, onView, busy } = props;
  const group = data.groups.find((g) => g.id === id);
  if (group === undefined) return null;
  return (
    <GroupList
      key={`${projectId}:${data.logType}:${id}`}
      title={text.checks[id].title}
      hint={text.checks[id].fix}
      columns={COLUMNS}
      {...{ group, busy, projectId, logType: data.logType }}
      {...placeIn(view, id, onView)}
    />
  );
}

/** The kinds of mistake with their counts, and the chosen one: each says what to do in the Excel. */
export function ToFix(props: ToFixProps) {
  const { data, view, onView } = props;
  const kinds = kindsOf(data);
  const chosen = kinds.find((k) => k.id === view.id)?.id ?? kinds[0]?.id;
  if (chosen === undefined) return <EmptyState title={text.fix.empty} description={text.fix.emptyHint} graphic={false} />;
  return (
    <div className="space-y-5">
      <p className="max-w-prose text-pretty text-sm">{data.groups.length === 0 ? text.fix.empty : text.fix.rows(data.rows, listedIn(data.groups))}</p>
      <div className={MASTER_DETAIL}>
        <KindPicker label={text.kinds.fix} kinds={kinds} chosen={chosen} onChoose={(id) => onView(firstPageOf(id))} />
        <div className="min-w-0">
          {chosen === LOOK_ALIKE ? <LookAlikes pairs={data.lookAlikes} {...placeIn(view, LOOK_ALIKE, onView)} /> : <Mistakes {...props} id={chosen} />}
        </div>
      </div>
    </div>
  );
}
