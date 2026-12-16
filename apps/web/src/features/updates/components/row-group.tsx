import { useRouter } from 'next/navigation';
import type { LogType } from '@innovo/contracts';
import { DataTable, Disclosure, type Column } from '@innovo/ui';
import { updatesMessages as text } from '../messages';

interface GroupRow {
  readonly id: string;
  readonly submittalRef: string;
  readonly rev: number;
  readonly title: string | null;
}

/** The two columns every list of this page has. */
export const rowColumns = <Row extends GroupRow>(): Column<Row>[] => [
  {
    id: 'submittalRef',
    header: text.columns.reference,
    width: '14rem',
    cell: (r) => (
      <span className="whitespace-nowrap font-semibold">
        {r.submittalRef} <span className="font-normal text-fg-muted">{text.rev(r.rev)}</span>
      </span>
    ),
  },
  { id: 'title', header: text.columns.title, wrap: true, clamp: 2, cellTitle: (r) => r.title ?? undefined, cell: (r) => r.title ?? '–' },
];

interface RowGroupProps<Row extends GroupRow> {
  title: string;
  hint?: string;
  count: number;
  rows: Row[];
  columns: Column<Row>[];
  defaultOpen: boolean;
  projectId: string;
  logType: LogType;
}

/** One list that opens and closes; a row opens the submittal in the register. */
export function RowGroup<Row extends GroupRow>({ title, hint, count, rows, columns, defaultOpen, projectId, logType }: RowGroupProps<Row>) {
  const router = useRouter();
  const open = (id: string) => router.push(`/submittals?${new URLSearchParams({ project: projectId, logType, open: id }).toString()}`);
  return (
    <Disclosure title={text.heading(title, count)} defaultOpen={defaultOpen}>
      <div className="space-y-2">
        {hint !== undefined && <p className="max-w-prose text-pretty text-sm text-fg-muted">{hint}</p>}
        <DataTable caption={title} columns={columns} rows={rows} getRowId={(r) => r.id} onRowClick={(r) => open(r.id)} layout="fixed" minTableWidth="50rem" scroll="page" />
        {rows.length < count && <p className="text-caption text-fg-muted">{text.more(rows.length, count)}</p>}
      </div>
    </Disclosure>
  );
}
