import type { Correction } from '@innovo/contracts';
import { Button, DataTable, type Column, type PaginationState } from '@innovo/ui';
import { formatDateTime } from '../lib/labels';
import { registerMessages } from '../messages';
import { correctionValue, fieldLabel, originColumns, projectColumns, reasonColumn, subjectColumns } from './correction-columns';

const text = registerMessages.corrections;
const ended = registerMessages.correctionHistory;

export interface CorrectionsTableProps {
  items: readonly Correction[];
  /** The project code of a row; null when one project is in view (its code on every row says nothing new). */
  codeOf: ((projectId: string) => string) | null;
  pagination: PaginationState | undefined;
}

const valueColumns: Column<Correction>[] = [
  { id: 'excel', header: text.columns.excelValue, width: '9rem', wrap: true, cell: (c) => correctionValue(c, 'excelValue') },
  { id: 'corrected', header: text.columns.corrected, width: '9rem', wrap: true, cell: (c) => <span className="font-medium">{correctionValue(c, 'correctedValue')}</span> },
];

function Table({ caption, columns, items, pagination }: { caption: string; columns: Column<Correction>[] } & Pick<CorrectionsTableProps, 'items' | 'pagination'>) {
  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={items}
      getRowId={(c) => c.id}
      layout="fixed"
      minTableWidth="72rem"
      stacked
      pagination={pagination}
    />
  );
}

/** Corrections the figures use now. `onWithdraw` is there for who may withdraw one. */
export function InForceTable({ items, codeOf, pagination, onWithdraw }: CorrectionsTableProps & { onWithdraw: ((c: Correction) => void) | null }) {
  const action: Column<Correction> = {
    id: 'actions',
    header: text.columns.actions,
    width: '7.5rem',
    cell: (c) => (
      <Button size="sm" variant="secondary" aria-label={text.withdrawFor(c.rowIdentity.submittalRef, fieldLabel(c))} onClick={() => onWithdraw?.(c)}>
        {text.withdraw}
      </Button>
    ),
  };
  const columns = [...projectColumns(codeOf), ...subjectColumns, ...valueColumns, reasonColumn, ...originColumns, ...(onWithdraw === null ? [] : [action])];
  return <Table caption={text.caption.inForce} columns={columns} items={items} pagination={pagination} />;
}

/** "Excel now matches the correction", "Excel value accepted" or "Withdrawn", by whom and when, with the note given. */
function Ended({ correction: c }: { correction: Correction }) {
  const how = c.resolution === null ? ended.statuses[c.status] : ended.resolutions[c.resolution];
  const who = [c.resolvedBy?.name, c.resolvedAt === null ? undefined : formatDateTime(c.resolvedAt)].filter(Boolean).join(', ');
  return (
    <span className="block min-w-0">
      <span className="block font-medium">{how}</span>
      {who !== '' && <span className="block text-caption text-fg-muted">{who}</span>}
      {c.resolutionReason && <span className="block text-caption wrap-anywhere">{c.resolutionReason}</span>}
    </span>
  );
}

const endedColumn: Column<Correction> = { id: 'closed', header: text.columns.closed, width: '13rem', wrap: true, cell: (c) => <Ended correction={c} /> };

/** Corrections that no longer apply. */
export function HistoryTable({ items, codeOf, pagination }: CorrectionsTableProps) {
  const columns = [...projectColumns(codeOf), ...subjectColumns, ...valueColumns, reasonColumn, ...originColumns, endedColumn];
  return <Table caption={text.caption.history} columns={columns} items={items} pagination={pagination} />;
}
