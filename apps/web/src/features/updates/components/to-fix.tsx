import type { DataCheckItem, DataChecks } from '@innovo/contracts';
import { EmptyState, type Column } from '@innovo/ui';
import { updatesMessages as text } from '../messages';
import { LookAlikes } from './look-alikes';
import { RowGroup, rowColumns } from './row-group';

const COLUMNS: Column<DataCheckItem>[] = [
  { id: 'excelRow', header: text.columns.excelRow, width: '6rem', cell: (r) => <span className="font-medium tabular-nums">{r.excelRow ?? '–'}</span> },
  ...rowColumns<DataCheckItem>(),
  { id: 'file', header: text.columns.file, width: '16rem', truncate: true, cellTitle: (r) => r.fileName, cell: (r) => r.fileName },
];

/** The mistakes of one log, each with what to do in the Excel, and the names that look alike. */
export function ToFix({ data, projectId }: { data: DataChecks; projectId: string }) {
  return (
    <div className="space-y-4">
      {data.groups.length === 0 ? (
        <EmptyState title={text.fix.empty} description={text.fix.emptyHint} graphic={false} />
      ) : (
        <p className="max-w-prose text-pretty text-sm">{text.fix.rows(data.rows)}</p>
      )}
      {data.groups.map((group, i) => (
        <RowGroup
          key={`${data.logType}:${group.id}`}
          title={text.checks[group.id].title}
          hint={text.checks[group.id].fix}
          count={group.count}
          rows={group.items}
          columns={COLUMNS}
          defaultOpen={i === 0}
          {...{ projectId, logType: data.logType }}
        />
      ))}
      {data.lookAlikes.length > 0 && <LookAlikes pairs={data.lookAlikes} />}
    </div>
  );
}
