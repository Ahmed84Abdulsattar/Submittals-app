import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card, DataTable, cx, formatRate, inlineLinkClass, statusColor, type Column } from '@innovo/ui';
import type { CountWithRate, KpiSummary, LogType, ProjectSummary } from '@innovo/contracts';
import { formatDateTime } from '@/shared/kpi';
import { formatCount } from '@/shared/project';
import { projectHref } from '../lib/project-link';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.projects;

type ProjectRow = KpiSummary['byProject'][number];

const meterColor = {
  approved: statusColor.A.mark,
  underReview: statusColor.UR.mark,
  rejected: statusColor.C.mark,
  overdue: 'var(--color-aqua)',
} as const;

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
function RateCell({ figure, total, color }: { figure: CountWithRate; total?: number; color: string }) {
  const secondary = total === undefined ? formatCount(figure.count) : text.countOf(formatCount(figure.count), formatCount(total));
  return (
    <span className="block min-w-16 tabular-nums">
      {formatRate(figure.rate)}
      <span className="block text-xs text-ink-muted">{secondary}</span>
      <Meter rate={figure.rate} color={color} />
    </span>
  );
}

function figures(r: ProjectRow) {
  return [
    { id: 'approved', header: text.approved, figure: r.tiles.approved, total: r.tiles.total, color: meterColor.approved },
    { id: 'underReview', header: text.underReview, figure: r.tiles.underReview, total: r.tiles.total, color: meterColor.underReview },
    { id: 'rejected', header: text.reviseOrRejected, figure: r.tiles.reviseOrRejected, total: r.tiles.total, color: meterColor.rejected },
    { id: 'overdue', header: text.overdue, figure: r.tiles.overdue, total: undefined, color: meterColor.overdue },
  ] as const;
}

/** Per row: when the project last synced, and its dashboard on the log in view. */
interface RowLinks {
  syncOf: (projectId: string) => string | null;
  hrefOf: (row: ProjectRow) => string;
}

function ProjectName({ row, links, asText }: { row: ProjectRow; links: RowLinks; asText?: boolean }) {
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
        {text.lastSync}: {synced ? formatDateTime(synced) : text.never}
      </span>
    </span>
  );
}

const FIGURE_IDS = ['approved', 'underReview', 'rejected', 'overdue'] as const;

/** One column per figure, built from the same `figures` list as the stacked phone view. */
function figureColumn(index: number): Column<ProjectRow> {
  const id = FIGURE_IDS[index] ?? 'approved';
  return {
    id,
    header: text[id === 'rejected' ? 'reviseOrRejected' : id],
    align: 'end',
    cell: (r) => {
      const f = figures(r)[index];
      return f ? <RateCell figure={f.figure} total={f.total} color={f.color} /> : null;
    },
  };
}

function columns(links: RowLinks): readonly Column<ProjectRow>[] {
  return [
    { id: 'project', header: text.project, className: 'min-w-40', wrap: true, cell: (r) => <ProjectName row={r} links={links} /> },
    { id: 'total', header: text.total, align: 'end', cell: (r) => formatCount(r.tiles.total) },
    ...FIGURE_IDS.map((_, i) => figureColumn(i)),
  ];
}

/** Phones (< 768 px, spec 4.3): one clickable card per project instead of a sideways-scrolling table. */
function StackedRows({ rows, links }: { rows: KpiSummary['byProject']; links: RowLinks }) {
  const router = useRouter();
  return (
    <ul aria-label={text.caption} className="flex flex-col gap-4 p-4 md:hidden">
      {rows.map((r) => (
        <li key={r.projectId}>
          <Card interactive onClick={() => router.push(links.hrefOf(r))}>
            <div className="space-y-3 text-start">
              <div className="flex items-start justify-between gap-3 pe-6">
                <ProjectName row={r} links={links} asText />
                <span className="shrink-0 text-sm tabular-nums">{text.count(formatCount(r.tiles.total))}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {figures(r).map((f) => (
                  <div key={f.id}>
                    <dt className="text-xs text-ink-muted">{f.header}</dt>
                    <dd>
                      <RateCell figure={f.figure} total={f.total} color={f.color} />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

interface ProjectRowsProps {
  rows: KpiSummary['byProject'];
  projects: readonly ProjectSummary[];
  /** The log in view: a project opens on the same log (D40). */
  logType: LogType;
}

/**
 * Audit A14: a project without rows in this log would be a row of "– 0 of 0" at full weight in four columns; it is
 * named once instead, in one muted line under the table, each name still opening its dashboard.
 */
function NoRowsLine({ rows, links }: { rows: KpiSummary['byProject']; links: RowLinks }) {
  if (rows.length === 0) return null;
  return (
    <p data-testid="projects-no-rows" className="m-0 border-t border-row px-4 py-3 text-caption text-fg-muted text-pretty sm:px-6">
      {text.noRows}{' '}
      {rows.map((r, i) => (
        <span key={r.projectId}>
          {i > 0 && ', '}
          <Link href={links.hrefOf(r)} className={inlineLinkClass}>
            {r.name}
          </Link>
        </span>
      ))}
    </p>
  );
}

/** The portfolio table: one row per project with its summary figures (stacked blocks on phones). */
export function ProjectRows({ rows, projects, logType }: ProjectRowsProps) {
  const router = useRouter();
  const links: RowLinks = {
    syncOf: (projectId) => projects.find((p) => p.id === projectId)?.lastSyncedAt ?? null,
    hrefOf: (row) => projectHref(row.code, logType),
  };
  const withRows = rows.filter((r) => r.tiles.total > 0);
  const empty = rows.filter((r) => r.tiles.total === 0);
  return (
    <Card title={text.heading} headingLevel={3} flush>
      <StackedRows rows={withRows} links={links} />
      <div className="hidden md:block">
        <DataTable
          caption={text.caption}
          columns={columns(links)}
          rows={withRows}
          getRowId={(r) => r.projectId}
          onRowClick={(r) => router.push(links.hrefOf(r))}
          maxHeightClass="max-h-80"
        />
      </div>
      <NoRowsLine rows={empty} links={links} />
    </Card>
  );
}
