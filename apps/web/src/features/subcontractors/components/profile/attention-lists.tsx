'use client';

import type { KpiTiles, PortfolioSubmittalQuery, Submittal } from '@innovo/contracts';
import { Button, Card, Skeleton, Tabs, formatDateTime, linkClass } from '@innovo/ui';
import Link from 'next/link';
import type { ReportFilters } from '@/shared/filters';
import { figureHref, type TileTarget } from '@/shared/kpi';
import { Refreshing } from '@/shared/navigation';
import { useShortList } from '../../hooks/use-subcontractor-profile';
import { rowHref } from '../../lib/register-link';
import { profileMessages } from '../../messages-profile';

const text = profileMessages.attention;
const ROWS = 5;

interface ListSpec {
  id: 'overdue' | 'underReview' | 'late';
  /** The register filter that shows the same rows. */
  target: TileTarget;
  query: Pick<PortfolioSubmittalQuery, 'status' | 'overdue' | 'lateVsPlan' | 'sort'>;
  count: (tiles: KpiTiles) => number;
  days: (row: Submittal) => number | null;
}

const LISTS: readonly ListSpec[] = [
  {
    id: 'overdue',
    target: { overdue: true },
    query: { overdue: true, sort: { field: 'overdueDays', direction: 'desc' } },
    count: (t) => t.overdue.count,
    days: (r) => r.overdueDays,
  },
  {
    id: 'underReview',
    target: { status: ['UR'] },
    query: { status: ['UR'], sort: { field: 'daysUnderReview', direction: 'desc' } },
    count: (t) => t.underReview.count,
    days: (r) => r.daysUnderReview,
  },
  {
    id: 'late',
    target: { lateVsPlan: true },
    query: { lateVsPlan: true, sort: { field: 'submissionDelayDays', direction: 'desc' } },
    count: (t) => t.lateVsPlan.count,
    days: (r) => r.submissionDelayDays,
  },
];

const titleOf = (r: Submittal): string | null =>
  r.logType === 'MS' ? (r.materialDescription ?? r.materialItem) : (r.title ?? r.drawingTitle);

interface RowProps {
  row: Submittal;
  spec: ListSpec;
  href: string;
  /** Null when the list is of one project: the code says nothing new then. */
  code: string | null;
}

function AttentionRow({ row, spec, href, code }: RowProps) {
  const days = spec.days(row);
  return (
    <li className="border-t border-hair first:border-t-0">
      <Link
        href={href}
        className="ui-focus flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-sm py-2 text-fg no-underline hover:bg-hover"
      >
        <span className="flex min-w-0 max-w-full flex-1 basis-60 flex-col">
          <span className="text-sm font-semibold">
            {row.submittalRef} <span className="font-normal text-fg-muted">Rev {row.rev}</span>
          </span>
          <span className="truncate text-xs text-fg-muted">
            {[code, titleOf(row)].filter(Boolean).join(' · ') || '–'}
          </span>
        </span>
        {days !== null && <span className="whitespace-nowrap text-sm font-medium">{text[spec.id].days(days)}</span>}
      </Link>
    </li>
  );
}

export interface AttentionListsProps {
  tiles: KpiTiles;
  /** The page's log and dates with the subcontractor's name: what the register links carry. */
  filters: ReportFilters;
  /** Their key: what the API filters by. */
  subcontractorKey: string;
  projectId: string | null;
  codeOf: (projectId: string) => string | undefined;
  /** When the Excel behind the overdue days was saved. */
  savedAt: string | null;
}

interface PanelProps extends AttentionListsProps {
  spec: ListSpec;
}

function ListRows({ rows, spec, ...props }: PanelProps & { rows: readonly Submittal[] }) {
  const { tiles, filters, projectId, codeOf, savedAt } = props;
  const words = text[spec.id];
  return (
    <div className="flex flex-col items-start gap-3">
      <ul aria-label={words.label} className="m-0 w-full list-none p-0">
        {rows.map((row) => (
          <AttentionRow
            key={row.id}
            row={row}
            spec={spec}
            href={rowHref(row, filters, spec.target)}
            code={projectId === null ? (codeOf(row.projectId) ?? null) : null}
          />
        ))}
      </ul>
      {spec.id === 'overdue' && savedAt !== null && <p className="m-0 text-xs text-fg-muted">{text.overdue.note(formatDateTime(savedAt))}</p>}
      {spec.count(tiles) > rows.length && (
        <Link href={figureHref(projectId, filters, spec.target)} className={linkClass}>
          {words.seeAll}
        </Link>
      )}
    </div>
  );
}

function ListPanel(props: PanelProps) {
  const { spec, filters, subcontractorKey, projectId } = props;
  const list = useShortList({
    ...filters,
    ...spec.query,
    subcontractor: [subcontractorKey],
    ...(projectId === null ? {} : { projectIds: [projectId] }),
    page: 1,
    pageSize: ROWS,
  });
  if (list.isPending) {
    return (
      <div role="status" aria-label={text.loading}>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (list.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        {text.failed}
        <Button variant="secondary" onClick={() => void list.refetch()}>
          {text.retry}
        </Button>
      </div>
    );
  }
  const rows = list.data.items;
  // D55: another project or log keeps the previous list, dimmed, until the new one arrives.
  return (
    <Refreshing busy={list.isPlaceholderData}>
      {rows.length === 0 ? <p className="m-0 text-sm text-fg-muted">{text[spec.id].empty}</p> : <ListRows rows={rows} {...props} />}
    </Refreshing>
  );
}

/**
 * What needs attention (docs/05 §15): their overdue, under-review and late-to-submit submittals, longest first, each row a
 * link to that row in the register. Only the open list is loaded.
 */
export function AttentionLists(props: AttentionListsProps) {
  const items = LISTS.map((spec) => ({
    id: spec.id,
    label: text[spec.id].label,
    count: spec.count(props.tiles),
    panel: <ListPanel key={spec.id} spec={spec} {...props} />,
  }));
  return (
    <Card title={text.title} description={text.description}>
      <Tabs label={text.tabs} items={items} />
    </Card>
  );
}
