'use client';

import type { LogType, MonthFigure } from '@innovo/contracts';
import { Card, DataTable, type Column } from '@innovo/ui';
import { formatMonth, formatMonthShort } from '@/shared/kpi';
import { formatChange, formatFigure } from '../lib/month-change';
import { monthEndMessages } from './messages';
import { useMonthReport } from './use-month-report';

const m = monthEndMessages.change;

const columnsOf = (before: string, now: string): readonly Column<MonthFigure>[] => [
  { id: 'figure', header: m.figure, cell: (f) => m.figures[f.id], className: 'min-w-40' },
  { id: 'before', header: formatMonthShort(before), align: 'end', cell: (f) => formatFigure(f, 'before') },
  { id: 'now', header: formatMonthShort(now), align: 'end', cell: (f) => formatFigure(f, 'now') },
  {
    id: 'change',
    header: m.change,
    align: 'end',
    cell: (f) => <span className="whitespace-nowrap font-semibold">{formatChange(f, monthEndMessages.figures.noChange) ?? m.unknown}</span>,
  },
];

/** A closed month of one log against the closed month before it; nothing for the first closed month. */
export function ChangeSince({ projectId, month, logType }: { projectId: string; month: string; logType: LogType }) {
  const report = useMonthReport(projectId, month);
  const change = report.data?.logs.find((l) => l.logType === logType)?.change;
  if (!change) return null;
  const heading = m.heading(formatMonth(change.previousMonth));
  return (
    <Card title={heading} description={m.description} flush lift={false}>
      <DataTable caption={heading} columns={columnsOf(change.previousMonth, month)} rows={change.figures} getRowId={(f) => f.id} />
    </Card>
  );
}
