'use client';

import { useState, type ReactNode } from 'react';
import type { AnalysisReviewRow, AnalysisSkippedRow } from '@innovo/contracts';
import { Button, Disclosure } from '@innovo/ui';
import { flowMessages } from '../flow-messages';
import { scanMessages } from '../scan-messages';

const m = scanMessages.manifest;
const SHOWN = 5;

interface Line {
  key: string;
  sheet: string;
  row: number;
  ref: string | null;
  /** Reason (skipped) or the missing fields (held for review). */
  detail: string;
}

interface RowsGroupProps {
  /** The disclosure text, also the region's name. */
  title: string;
  note: string;
  detailHeader: string;
  /** Listed rows, in file order (the API lists at most 100). */
  lines: readonly Line[];
  total: number;
}

function RowsTable({ lines, detailHeader }: { lines: readonly Line[]; detailHeader: string }) {
  const head = 'px-2 py-1.5 text-start text-xs font-semibold text-fg-muted';
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th scope="col" className={head}>{m.columns.sheet}</th>
            <th scope="col" className={`${head} text-end`}>{m.columns.row}</th>
            <th scope="col" className={head}>{m.columns.ref}</th>
            <th scope="col" className={head}>{detailHeader}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key} className="[&>td]:border-t [&>td]:border-hair">
              <td className="px-2 py-1.5">{l.sheet}</td>
              <td className="px-2 py-1.5 text-end tabular-nums">{l.row}</td>
              <td className="px-2 py-1.5 font-medium [overflow-wrap:anywhere]">{l.ref ?? <span className="text-fg-muted">{m.noRef}</span>}</td>
              <td className="px-2 py-1.5 text-fg-muted">{l.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One disclosure group of the manifest: closed by default, then five rows and "Show all". */
function RowsGroup({ title, note, detailHeader, lines, total }: RowsGroupProps): ReactNode {
  const [all, setAll] = useState(false);
  if (total === 0) return null;
  const visible = all ? lines : lines.slice(0, SHOWN);
  return (
    <section aria-label={title}>
      <Disclosure title={title}>
        <div className="space-y-2">
          <p className="text-xs text-fg-muted">{note}</p>
          <RowsTable lines={visible} detailHeader={detailHeader} />
          {lines.length > SHOWN && (
            <Button variant="tertiary" size="sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? m.showLess : m.showAll(lines.length)}
            </Button>
          )}
          {all && total > lines.length && <p className="text-xs text-fg-muted">{m.notListed(lines.length, total)}</p>}
        </div>
      </Disclosure>
    </section>
  );
}

const reasonOf = (row: AnalysisSkippedRow): string => {
  const reason = flowMessages.skipReasons[row.reason];
  return row.fields.length > 0 ? `${reason} (${row.fields.join(', ')})` : reason;
};

/** Rows that are never imported. Titled "· no Submittal Ref. No." when that is why every listed row is skipped. */
export function SkippedList({ rows, total }: { rows: readonly AnalysisSkippedRow[]; total: number }) {
  const lines = rows.map((r) => ({ key: `${r.sheet}-${r.row}`, sheet: r.sheet, row: r.row, ref: r.ref, detail: reasonOf(r) }));
  const noRef = rows.length > 0 && rows.every((r) => r.ref === null);
  const title = noRef ? m.skipped(total) : m.skippedMixed(total);
  return <RowsGroup title={title} note={m.skippedNote} detailHeader={m.columns.reason} lines={lines} total={total} />;
}

/** D33: rows held for review after the import; not counted until an admin accepts them. */
export function ReviewList({ rows, total }: { rows: readonly AnalysisReviewRow[]; total: number }) {
  const lines = rows.map((r) => ({
    key: `${r.sheet}-${r.row}`,
    sheet: r.sheet,
    row: r.row,
    ref: r.ref,
    detail: r.fields.length > 0 ? r.fields.join(', ') : flowMessages.summary.missing([]),
  }));
  return <RowsGroup title={m.held(total)} note={m.heldNote} detailHeader={m.columns.missing} lines={lines} total={total} />;
}
