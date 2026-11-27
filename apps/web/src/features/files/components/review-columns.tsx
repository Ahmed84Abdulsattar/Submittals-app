import Link from 'next/link';
import type { ReviewRow } from '@innovo/contracts';
import { IconButton, formatDateTime, type Column } from '@innovo/ui';
import type { Decision } from '../hooks/use-deferred-decisions';
import { reviewMessages as m } from '../messages';
import { fileHref } from '../lib/href';

function decisionCell(r: ReviewRow) {
  if (r.decision === 'PENDING' || !r.decidedBy || !r.decidedAt) return m.decisions[r.decision];
  return (
    <span className="block">
      {m.decisions[r.decision]}
      <span className="block text-xs text-fg-muted">
        {m.decidedBy(r.decidedBy.name, formatDateTime(r.decidedAt))}
      </span>
    </span>
  );
}

/** "MAR!34": sheet and Excel row as one 13 / 500 tag, the way a spreadsheet names a cell. */
function RowTag({ row }: { row: ReviewRow }) {
  return (
    <span className="inline-flex items-center rounded-[4px] border border-hair px-1.5 py-0.5 text-[13px] font-medium">
      {m.rowTag(row.sheet, row.rowNumber)}
    </span>
  );
}

function MissingTags({ missing }: { missing: readonly string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {missing.map((name) => (
        <span key={name} className="rounded-full bg-subtle px-2 py-0.5 text-xs text-fg-muted">
          {name}
        </span>
      ))}
    </span>
  );
}

function RowDecisions({
  row,
  decide,
}: {
  row: ReviewRow;
  decide: (row: ReviewRow, d: Decision) => void;
}) {
  return (
    <span className="flex justify-end gap-1">
      <IconButton
        icon="check"
        label={m.acceptRow(row.ref, row.rowNumber)}
        onClick={() => decide(row, 'ACCEPTED')}
      />
      <IconButton
        icon="x"
        label={m.rejectRow(row.ref, row.rowNumber)}
        onClick={() => decide(row, 'REJECTED')}
      />
    </span>
  );
}

export interface ReviewColumnOptions {
  showProject: boolean;
  /** Set on the To review tab: Accept / Reject icon pills at the row end; otherwise the decision column. */
  decide: ((row: ReviewRow, d: Decision) => void) | null;
}

const projectColumn: Column<ReviewRow> = {
  id: 'file',
  header: m.columns.file,
  cell: (r) => (
    <Link href={fileHref(r.fileId)} className="ui-focus underline underline-offset-2 hover:no-underline">
      {r.project.code}
    </Link>
  ),
};

/** Columns of the triage queue (the DataTable adds the select column): (project), sheet!row, Ref, Rev, what is missing, then decisions. */
export function reviewColumns({ showProject, decide }: ReviewColumnOptions): readonly Column<ReviewRow>[] {
  const all: (Column<ReviewRow> | null)[] = [
    showProject ? projectColumn : null,
    { id: 'row', header: m.columns.row, cell: (r) => <RowTag row={r} /> },
    { id: 'ref', header: m.columns.ref, cell: (r) => <span className="font-medium">{r.ref}</span> },
    { id: 'rev', header: m.columns.rev, cell: (r) => r.rev ?? m.noRev },
    { id: 'missing', header: m.columns.missing, wrap: true, className: 'min-w-48', cell: (r) => <MissingTags missing={r.missing} /> },
    decide
      ? { id: 'decide', header: m.columns.decide, align: 'end', cell: (r) => <RowDecisions row={r} decide={decide} /> }
      : { id: 'decision', header: m.columns.decision, cell: decisionCell },
  ];
  return all.filter((c): c is Column<ReviewRow> => c !== null);
}
