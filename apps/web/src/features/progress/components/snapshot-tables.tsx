'use client';

import { useState } from 'react';
import { Card, DataTable, EmptyState, formatRate, type Column, type PaginationState, type SortState } from '@innovo/ui';
import type { MonthEndSnapshot, SubcontractorKpis } from '@innovo/contracts';
import { formatDate, formatDateTime, formatSavedAt } from '@/shared/kpi';
import { formatCount, formatPercent } from '@/shared/project';
import { sortSubcontractors } from '../lib/subcontractor-rows';
import { progressMessages } from '../messages';

const detail = progressMessages.detail;
const sub = progressMessages.subcontractors;

interface FigureRow {
  id: string;
  label: string;
  value: string;
}

/** The closed month in counts, as the Excel report shows it; the approval rate is the only percentage. */
function figureRows(s: MonthEndSnapshot): FigureRow[] {
  const t = s.kpis.tiles;
  return [
    { id: 'total', label: detail.total, value: formatCount(t.total) },
    { id: 'approved', label: detail.approved, value: formatCount(t.approved.count) },
    { id: 'underReview', label: detail.underReview, value: formatCount(t.underReview.count) },
    { id: 'rejected', label: detail.reviseOrRejected, value: formatCount(t.reviseOrRejected.count) },
    { id: 'overdue', label: detail.overdue, value: formatCount(t.overdue.count) },
    { id: 'late', label: detail.lateVsPlan, value: formatCount(t.lateVsPlan.count) },
    { id: 'approvalRate', label: detail.approvalRate, value: formatRate(s.kpis.approvalRate) },
  ];
}

const figureColumns: readonly Column<FigureRow>[] = [
  { id: 'label', header: detail.figure, cell: (r) => r.label, className: 'min-w-56' },
  { id: 'value', header: detail.count, align: 'end', cell: (r) => r.value },
];

export function ClosedFigures({ snapshot }: { snapshot: MonthEndSnapshot }) {
  return (
    <Card title={detail.countsHeading} flush lift={false}>
      <DataTable caption={detail.countsCaption} columns={figureColumns} rows={figureRows(snapshot)} getRowId={(r) => r.id} />
    </Card>
  );
}

type CountKey = 'total' | 'approved' | 'underReview' | 'reviseOrRejected' | 'overdue';

/** The column id is the figure it shows: `sortSubcontractors` sorts on it. */
const subCount = (id: CountKey): Column<SubcontractorKpis> => ({ id, header: sub[id], align: 'end', sortable: true, cell: (s) => formatCount(s[id]) });

const subColumns: readonly Column<SubcontractorKpis>[] = [
  { id: 'name', header: sub.name, sortable: true, cell: (s) => s.name, className: 'min-w-48' },
  subCount('total'),
  subCount('approved'),
  subCount('underReview'),
  subCount('reviseOrRejected'),
  subCount('overdue'),
  { id: 'approvalRate', header: sub.approvalRate, align: 'end', sortable: true, cell: (s) => formatRate(s.approvalRate) },
];

const SUBCONTRACTORS_PER_PAGE = 25;

/** Sort and page of the frozen rows; a list that fits on one page has no paging bar. */
function useSubcontractorRows(rows: readonly SubcontractorKpis[]) {
  const [sort, setSort] = useState<SortState | null>(null);
  const [wanted, setPage] = useState(1);
  const page = Math.min(wanted, Math.max(1, Math.ceil(rows.length / SUBCONTRACTORS_PER_PAGE)));
  const start = (page - 1) * SUBCONTRACTORS_PER_PAGE;
  const pagination: PaginationState | undefined =
    rows.length > SUBCONTRACTORS_PER_PAGE
      ? { page, pageSize: SUBCONTRACTORS_PER_PAGE, total: rows.length, onPageChange: setPage }
      : undefined;
  const onSortChange = (next: SortState | null) => {
    setSort(next);
    setPage(1);
  };
  return { rows: sortSubcontractors(rows, sort).slice(start, start + SUBCONTRACTORS_PER_PAGE), sort, onSortChange, pagination };
}

export function ClosedSubcontractors({ rows }: { rows: readonly SubcontractorKpis[] }) {
  const table = useSubcontractorRows(rows);
  return (
    <Card title={sub.heading} flush lift={false}>
      <DataTable
        caption={sub.caption}
        columns={subColumns}
        {...table}
        getRowId={(s) => s.key}
        empty={<EmptyState title={sub.empty} graphic={false} />}
      />
    </Card>
  );
}

/** Who closed the version, when, the review days and rejection target in force, and the Excel save times. */
export function SnapshotFacts({ snapshot }: { snapshot: MonthEndSnapshot }) {
  const saved = snapshot.sourceFiles.flatMap((f) => (f.lastSavedAt ? [formatSavedAt(f.lastSavedAt)] : []));
  const facts: [string, string][] = [
    [detail.reportDate, formatDate(snapshot.reportDate)],
    [detail.version, String(snapshot.version)],
    [detail.closedBy, snapshot.closedBy?.name ?? progressMessages.versions.system],
    [detail.closedAt, formatDateTime(snapshot.closedAt)],
    [detail.reviewDays, detail.reviewDaysValue(snapshot.reviewDaysRev0, snapshot.reviewDaysResubmission)],
    [detail.rejectionTarget, formatPercent(snapshot.rejectionTarget)],
    [detail.sourceFiles, saved.length > 0 ? saved.join('; ') : detail.noSavedTime],
  ];
  return (
    <Card title={detail.facts} lift={false}>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {facts.map(([term, value]) => (
          <div key={term} className="flex flex-col">
            <dt className="text-ink-muted">{term}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
