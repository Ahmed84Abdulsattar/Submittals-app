'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, Card, DataTable, ErrorState, Select, formatRate, type Column } from '@innovo/ui';
import type { KpiSummary, LogType, MonthStatus } from '@innovo/contracts';
import { formatMonth } from '@/shared/kpi';
import { formatCount } from '@/shared/project';
import { useSnapshot } from '../hooks/use-progress';
import { progressMessages } from '../messages';
import { busyMessageOf } from '@/shared/api';

const text = progressMessages.comparison;
const d = progressMessages.detail;

interface Side {
  label: string;
  kpis: KpiSummary;
}

interface Row {
  id: string;
  label: string;
  cell: (kpis: KpiSummary) => string;
}

/** Closed-month detail: counts as in Excel, and the approval rate as the one percentage; nothing is subtracted or recomputed here. */
const ROWS: readonly Row[] = [
  { id: 'total', label: d.total, cell: (k) => formatCount(k.tiles.total) },
  { id: 'approved', label: d.approved, cell: (k) => formatCount(k.tiles.approved.count) },
  { id: 'underReview', label: d.underReview, cell: (k) => formatCount(k.tiles.underReview.count) },
  { id: 'rejected', label: d.reviseOrRejected, cell: (k) => formatCount(k.tiles.reviseOrRejected.count) },
  { id: 'overdue', label: d.overdue, cell: (k) => formatCount(k.tiles.overdue.count) },
  { id: 'late', label: d.lateVsPlan, cell: (k) => formatCount(k.tiles.lateVsPlan.count) },
  { id: 'approvalRate', label: d.approvalRate, cell: (k) => formatRate(k.approvalRate) },
];

function columns(left: Side, right: Side): readonly Column<Row>[] {
  return [
    { id: 'figure', header: text.figure, cell: (r) => r.label, className: 'min-w-48' },
    { id: 'left', header: left.label, align: 'end', cell: (r) => r.cell(left.kpis) },
    { id: 'right', header: right.label, align: 'end', cell: (r) => r.cell(right.kpis) },
  ];
}

interface ComparisonProps {
  projectId: string;
  logType: LogType;
  /** The month on screen, with its figures (live or closed). */
  current: Side;
  /** Closed months other than the one on screen. */
  candidates: readonly MonthStatus[];
  compare: string | null;
  onCompare: (month: string | null) => void;
}

/** The month picker behind a secondary pill; the popover closes on Escape or an outside press. */
function ComparePill({ options, compare, onCompare }: Pick<ComparisonProps, 'compare' | 'onCompare'> & { options: SelectOptions }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', away);
    document.addEventListener('pointerdown', away);
    return () => {
      document.removeEventListener('keydown', away);
      document.removeEventListener('pointerdown', away);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-block">
      <Button variant="secondary" icon="chevron-down" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((v) => !v)}>
        {compare ? text.pillWith(formatMonth(compare)) : text.pill}
      </Button>
      {open && (
        <div className="absolute start-0 top-full z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-hair bg-surface p-4 shadow-lg">
          <Select
            label={text.with}
            placeholder={text.none}
            options={options}
            value={compare ?? ''}
            onChange={(e) => onCompare(e.target.value === '' ? null : e.target.value)}
          />
        </div>
      )}
    </div>
  );
}

type SelectOptions = { value: string; label: string }[];

/** Month-to-month comparison of the headline KPIs: a pill with a popover, then the table once a month is chosen. */
export function Comparison({ projectId, logType, current, candidates, compare, onCompare }: ComparisonProps) {
  const other = useSnapshot(projectId, compare, logType);
  const options = candidates.map((m) => ({ value: m.month, label: formatMonth(m.month) }));
  // Nothing to compare with: the page's one caption (under the month chip) says so (audit D54).
  if (options.length === 0) return null;
  return (
    <div className="space-y-4">
      <ComparePill options={options} compare={compare} onCompare={onCompare} />
      {other.error && <ErrorState title={text.failed} message={busyMessageOf(other.error) ?? other.error.message} onRetry={other.retry} />}
      {other.data && compare && (
        <Card title={text.heading} lift={false}>
          <DataTable
            caption={text.caption}
            columns={columns(current, { label: formatMonth(compare), kpis: other.data.kpis })}
            rows={ROWS}
            getRowId={(r) => r.id}
          />
        </Card>
      )}
    </div>
  );
}
