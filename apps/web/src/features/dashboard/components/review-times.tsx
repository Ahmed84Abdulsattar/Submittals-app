'use client';

import { useState } from 'react';
import { Button, Card, DataTable, formatRate, type Column } from '@innovo/ui';
import type { ReviewTimes } from '@innovo/contracts';
import { formatCount } from '@/shared/project';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.review;

type Times = ReviewTimes['all'];
interface Row {
  readonly id: string;
  readonly part: 'revision' | 'discipline';
  readonly label: string;
  readonly allowedDays?: number | null;
  readonly times: Times;
}

const rowsOf = ({ rev0, resubmission, byDiscipline }: ReviewTimes): Row[] => [
  { id: 'rev0', part: 'revision', label: text.rev0, allowedDays: rev0.allowedDays, times: rev0 },
  { id: 'resubmission', part: 'revision', label: text.resubmission, allowedDays: resubmission.allowedDays, times: resubmission },
  ...byDiscipline.map((d): Row => ({ id: `discipline:${d.key}`, part: 'discipline', label: d.label, times: d })),
];

const COLUMNS: readonly Column<Row>[] = [
  {
    id: 'label',
    header: text.reviews,
    wrap: true,
    cell: (r) => (
      <span className="block">
        <span className="font-medium">{r.label}</span>
        {r.allowedDays !== undefined && <span className="block text-xs text-ink-muted">{r.allowedDays === null ? text.allowedDiffers : text.allowed(r.allowedDays)}</span>}
      </span>
    ),
  },
  { id: 'days', header: text.average, align: 'end', cell: (r) => <span className="tabular-nums">{text.days(r.times.averageDays)}</span> },
  {
    id: 'inTime',
    header: text.inTime,
    align: 'end',
    cell: (r) => (
      <span className="block tabular-nums">
        {formatRate(r.times.inTime.rate)}
        <span className="block text-xs text-ink-muted">{text.of(formatCount(r.times.inTime.count), formatCount(r.times.answered))}</span>
      </span>
    ),
  },
];

/**
 * How long the consultant takes to answer, against the review days of the project (docs/05 section 19). The card
 * answers the question in its two "By revision" rows; the row per discipline opens in place (it made the card the
 * tallest of the page, about 800 px at seven disciplines).
 */
export function ReviewTimesCard({ times, className }: { times: ReviewTimes; className?: string }) {
  const [open, setOpen] = useState(false);
  const { all, undated } = times;
  if (all.answered === 0) return <Card className={className} headingLevel={3} title={text.title} description={text.none} />;
  const rows = rowsOf(times).filter((r) => open || r.part === 'revision');
  const disciplines = times.byDiscipline.length;
  return (
    <Card className={className} headingLevel={3} title={text.title} description={text.summary(text.days(all.averageDays), formatRate(all.inTime.rate))}>
      <DataTable
        caption={text.title}
        columns={COLUMNS}
        rows={rows}
        getRowId={(r) => r.id}
        groupBy={(r) => ({ id: r.part, label: text.parts[r.part] })}
        scroll="page"
      />
      {disciplines > 0 && (
        <Button
          variant="tertiary"
          size="sm"
          className="mt-3"
          aria-expanded={open}
          trailingIcon={open ? 'chevron-up' : 'chevron-down'}
          onClick={() => setOpen(!open)}
        >
          {open ? text.hideDisciplines : text.showDisciplines(disciplines)}
        </Button>
      )}
      <p className="mt-3 text-pretty text-caption text-fg-muted">
        {text.how}
        {undated > 0 && ` ${text.undated(undated)}`}
      </p>
    </Card>
  );
}
