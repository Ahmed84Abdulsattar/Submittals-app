import Link from 'next/link';
import { cx, formatRate, inlineLinkClass, statusColor, type Column } from '@innovo/ui';
import type { CountWithRate } from '@innovo/contracts';
import { formatDateTime } from '@/shared/kpi';
import { formatCount } from '@/shared/project';
import type { ProjectRow } from '../lib/project-order';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.projects;

/** Thin meter of an API rate (geometry only). */
function Meter({ rate, color }: { rate: number | null; color: string }) {
  if (rate === null) return null;
  return (
    <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-fg/10">
      <span className="block h-full rounded-full" style={{ inlineSize: `${Math.min(1, rate) * 100}%`, background: color }} />
    </span>
  );
}

/** The API's rate first, then "38 of 71" (count of the project's total) as secondary text, with a meter. */
export function RateCell({ figure, total, color }: { figure: CountWithRate; total?: number | undefined; color: string }) {
  const secondary = total === undefined ? formatCount(figure.count) : text.countOf(formatCount(figure.count), formatCount(total));
  return (
    <span className="block min-w-16 tabular-nums">
      {formatRate(figure.rate)}
      <span className="block text-xs text-ink-muted">{secondary}</span>
      <Meter rate={figure.rate} color={color} />
    </span>
  );
}

/** The four figures of a project, in the order of the columns; overdue has its own base, so no "of total". */
export const FIGURES = [
  { id: 'approved', color: statusColor.A.mark, ofTotal: true },
  { id: 'underReview', color: statusColor.UR.mark, ofTotal: true },
  { id: 'reviseOrRejected', color: statusColor.C.mark, ofTotal: true },
  { id: 'overdue', color: 'var(--color-aqua)', ofTotal: false },
] as const;

/** Per row: when the project last synced, and its dashboard on the log in view. */
export interface RowLinks {
  syncOf: (projectId: string) => string | null;
  hrefOf: (row: ProjectRow) => string;
}

export function ProjectName({ row, links, asText }: { row: ProjectRow; links: RowLinks; asText?: boolean }) {
  const synced = links.syncOf(row.projectId);
  return (
    <span className="block">
      {asText ? (
        <span className="font-medium">{row.name}</span>
      ) : (
        // Named by its visible text, the project name (WCAG 2.5.3: no "Open …" label that hides it).
        <Link href={links.hrefOf(row)} className={cx(inlineLinkClass, 'font-medium')}>
          {row.name}
        </Link>
      )}
      <span className="block text-xs text-ink-muted">
        {row.code} · {text.lastSync}: {synced ? formatDateTime(synced) : text.never}
      </span>
    </span>
  );
}

/** One column per figure, from the same list as the stacked phone view. */
export function projectColumns(links: RowLinks): readonly Column<ProjectRow>[] {
  return [
    { id: 'project', header: text.project, className: 'min-w-40', wrap: true, sortable: true, cell: (r) => <ProjectName row={r} links={links} /> },
    { id: 'total', header: text.total, align: 'end', sortable: true, cell: (r) => formatCount(r.tiles.total) },
    ...FIGURES.map(
      (f): Column<ProjectRow> => ({
        id: f.id,
        header: text[f.id],
        align: 'end',
        sortable: true,
        cell: (r) => <RateCell figure={r.tiles[f.id]} total={f.ofTotal ? r.tiles.total : undefined} color={f.color} />,
      }),
    ),
  ];
}
