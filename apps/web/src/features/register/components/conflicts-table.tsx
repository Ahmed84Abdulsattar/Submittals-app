import type { Correction } from '@innovo/contracts';
import { Button, DataTable, type Column, type PaginationState } from '@innovo/ui';
import { registerMessages } from '../messages';
import type { Decision } from './conflict-dialog';
import { correctionValue, fieldLabel, originColumns, projectColumns, subjectColumns } from './correction-columns';

const text = registerMessages.conflicts;

function Decisions({ correction: r, canResolve, onDecide }: {
  correction: Correction;
  canResolve: boolean;
  onDecide: (d: Decision) => void;
}) {
  const label = fieldLabel(r);
  const ref = r.rowIdentity.submittalRef;
  return (
    <span className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="secondary"
        disabled={!canResolve}
        aria-label={text.keepFor(ref, label)}
        onClick={() => onDecide({ correction: r, decision: 'KEEP_CORRECTION' })}
      >
        {text.keep}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        disabled={!canResolve}
        aria-label={text.acceptFor(ref, label)}
        onClick={() => onDecide({ correction: r, decision: 'ACCEPT_EXCEL' })}
      >
        {text.accept}
      </Button>
    </span>
  );
}

function columns({ canResolve, onDecide, codeOf }: ConflictsTableProps): Column<Correction>[] {
  const c = text.columns;
  return [
    ...projectColumns(codeOf),
    ...subjectColumns,
    { id: 'previous', header: c.previousExcel, width: '8.5rem', wrap: true, cell: (r) => correctionValue(r, 'excelValue') },
    { id: 'corrected', header: c.corrected, width: '8.5rem', wrap: true, cell: (r) => <span className="font-medium">{correctionValue(r, 'correctedValue')}</span> },
    { id: 'now', header: c.newExcel, width: '8.5rem', wrap: true, cell: (r) => correctionValue(r, 'conflictExcelValue') },
    { id: 'reason', header: c.reason, wrap: true, cell: (r) => r.reason },
    ...originColumns,
    {
      id: 'actions',
      header: c.actions,
      width: '11rem',
      wrap: true,
      cell: (r) => <Decisions correction={r} canResolve={canResolve} onDecide={onDecide} />,
    },
  ];
}

interface ConflictsTableProps {
  conflicts: readonly Correction[];
  /** False while the corrections kill switch is off: the list stays readable, the decisions are disabled. */
  canResolve: boolean;
  onDecide: (decision: Decision) => void;
  /** The project code of a row; null when one project is in view. */
  codeOf: ((projectId: string) => string) | null;
  pagination: PaginationState | undefined;
}

/** Open conflicts with Keep correction / Accept Excel per row. */
export function ConflictsTable(props: ConflictsTableProps) {
  return (
    <DataTable
      caption={text.caption}
      columns={columns(props)}
      rows={props.conflicts}
      getRowId={(r) => r.id}
      layout="fixed"
      minTableWidth="78rem"
      stacked
      pagination={props.pagination}
    />
  );
}
