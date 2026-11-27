import type { Correction } from '@innovo/contracts';
import { Button, DataTable, type Column } from '@innovo/ui';
import { describeField, displayField } from '../lib/fields';
import { formatDateTime } from '../lib/labels';
import { registerMessages } from '../messages';
import type { Decision } from './conflict-dialog';

const text = registerMessages.conflicts;

type ValueKey = 'excelValue' | 'correctedValue' | 'conflictExcelValue';

function valueOf(c: Correction, pick: ValueKey): string {
  return displayField(describeField(c.rowIdentity.logType, c.field).kind, c[pick]);
}

function Decisions({ correction: r, canResolve, onDecide }: {
  correction: Correction;
  canResolve: boolean;
  onDecide: (d: Decision) => void;
}) {
  const label = describeField(r.rowIdentity.logType, r.field).label;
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

function columns(canResolve: boolean, onDecide: (d: Decision) => void): Column<Correction>[] {
  const c = text.columns;
  return [
    { id: 'row', header: c.row, className: 'min-w-48', cell: (r) => `${r.rowIdentity.submittalRef} · Rev ${r.rowIdentity.rev}` },
    { id: 'field', header: c.field, cell: (r) => describeField(r.rowIdentity.logType, r.field).label },
    { id: 'previous', header: c.previousExcel, cell: (r) => valueOf(r, 'excelValue') },
    { id: 'corrected', header: c.corrected, cell: (r) => <span className="font-medium">{valueOf(r, 'correctedValue')}</span> },
    { id: 'now', header: c.newExcel, cell: (r) => valueOf(r, 'conflictExcelValue') },
    { id: 'reason', header: c.reason, wrap: true, className: 'min-w-56 max-w-sm', cell: (r) => r.reason },
    { id: 'by', header: c.madeBy, className: 'min-w-44', cell: (r) => `${r.createdBy.name}, ${formatDateTime(r.createdAt)}` },
    {
      id: 'actions',
      header: c.actions,
      className: 'min-w-64',
      cell: (r) => <Decisions correction={r} canResolve={canResolve} onDecide={onDecide} />,
    },
  ];
}

interface ConflictsTableProps {
  conflicts: readonly Correction[];
  /** False while the corrections kill switch is off: the list stays readable, the decisions are disabled. */
  canResolve: boolean;
  onDecide: (decision: Decision) => void;
}

/** Open conflicts with Keep correction / Accept Excel per row. */
export function ConflictsTable({ conflicts, canResolve, onDecide }: ConflictsTableProps) {
  return (
    <DataTable caption={text.caption} columns={columns(canResolve, onDecide)} rows={conflicts} getRowId={(r) => r.id} />
  );
}
