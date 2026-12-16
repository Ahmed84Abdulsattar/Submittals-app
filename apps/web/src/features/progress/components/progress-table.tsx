import { Card, DataTable, formatRate, type Column } from '@innovo/ui';
import type { MonthlyProgress, MonthlyProgressPoint } from '@innovo/contracts';
import { formatMonth } from '@/shared/kpi';
import { formatCount } from '@/shared/project';
import { progressMessages } from '../messages';

const text = progressMessages.table;

const num = (read: (p: MonthlyProgressPoint) => number) => (p: MonthlyProgressPoint) => formatCount(read(p));

/** Counts as in the Excel template (zeros muted, audit D54); the cumulative approval rate is the only percentage (docs/05 section 11). */
const columns: readonly Column<MonthlyProgressPoint>[] = [
  { id: 'month', header: text.month, cell: (p) => formatMonth(p.month), className: 'min-w-28' },
  { id: 'submitted', muteZero: true, header: text.submitted, align: 'end', cell: num((p) => p.submitted) },
  { id: 'approved', muteZero: true, header: text.approved, align: 'end', cell: num((p) => p.approved) },
  { id: 'cumulativeSubmitted', muteZero: true, header: text.cumulativeSubmitted, align: 'end', cell: num((p) => p.cumulativeSubmitted) },
  { id: 'cumulativeApproved', muteZero: true, header: text.cumulativeApproved, align: 'end', cell: num((p) => p.cumulativeApproved) },
  { id: 'rate', header: text.cumulativeRate, align: 'end', cell: (p) => formatRate(p.cumulativeApprovalRate) },
];

/** The 12-month progress table of a live month or a closed snapshot, as the API returned it. */
export function ProgressTable({ progress }: { progress: MonthlyProgress }) {
  return (
    <Card title={text.heading} flush>
      <DataTable stacked caption={text.caption} columns={columns} rows={progress.months} getRowId={(p) => p.month} />
    </Card>
  );
}
