import { useRouter } from 'next/navigation';
import type { ProjectSummary, Submittal, SubmittalPage } from '@innovo/contracts';
import { DataTable, EmptyState, type Column, type RowGroup } from '@innovo/ui';
import type { ReportFilters } from '@/shared/filters';
import { formatDate } from '@/shared/kpi';
import { PAGE_SIZE, dateOf, registerHref, titleOf, weekStart, type Step } from '../lib/look-ahead';
import { lookAheadMessages as text } from '../messages';

interface StepTableProps {
  step: Step;
  data: SubmittalPage;
  projects: readonly ProjectSummary[];
  /** False when one project is chosen: its code on every row says nothing new. */
  showProject: boolean;
  filters: ReportFilters;
  /** The day the figures are of (the KPI answer's report date); undefined while it loads. */
  reportDate?: string;
  onPageChange: (page: number) => void;
}

/** The group a row is listed under: its week, or, for a due date before the report date, the one group of passed dates. */
function groupOf(step: Step, row: Submittal, reportDate: string | undefined): RowGroup {
  const date = dateOf(step, row) ?? '';
  // ISO dates compare as text. Such a row is still listed because the Excel was saved before its due date (docs/05 section 16).
  if (step === 'back' && reportDate !== undefined && date !== '' && date < reportDate) return { id: 'passed', label: text.back.passed };
  const week = weekStart(date);
  return { id: week, label: text.weekOf(formatDate(week)) };
}

const c = text.columns;

function columnsOf(step: Step, projects: readonly ProjectSummary[], showProject: boolean): Column<Submittal>[] {
  const codeOf = (id: string) => projects.find((p) => p.id === id)?.code ?? '…';
  return [
    { id: 'date', header: text[step].date, width: '9rem', cell: (r) => <span className="font-medium tabular-nums">{formatDate(dateOf(step, r) ?? '')}</span> },
    ...(showProject ? [{ id: 'project', header: c.project, width: '6rem', cell: (r: Submittal) => <span className="ui-code-tag">{codeOf(r.projectId)}</span> }] : []),
    {
      id: 'submittalRef',
      header: c.reference,
      width: '14rem',
      stack: 'title',
      cell: (r) => (
        <span className="whitespace-nowrap font-semibold">
          {r.submittalRef} <span className="font-normal text-fg-muted">Rev {r.rev}</span>
        </span>
      ),
    },
    { id: 'title', header: c.title, wrap: true, clamp: 2, cellTitle: (r) => titleOf(r) ?? undefined, cell: (r) => titleOf(r) ?? '–' },
    { id: 'subcontractor', header: c.subcontractor, width: '13rem', truncate: true, cellTitle: (r) => r.subcontractor ?? undefined, cell: (r) => r.subcontractor ?? <span className="text-fg-muted">{text.noSubcontractor}</span> },
  ];
}

/** The rows of one list under a header per week (passed due dates first, under their own header); a row opens the submittal in the register. */
export function StepTable({ step, data, projects, showProject, filters, reportDate, onPageChange }: StepTableProps) {
  const router = useRouter();
  const words = text[step];
  if (data.total === 0) return <EmptyState title={words.empty} description={words.emptyHint} graphic={false} />;
  return (
    <DataTable
      caption={words.caption}
      columns={columnsOf(step, projects, showProject)}
      rows={data.items}
      getRowId={(r) => r.id}
      groupBy={(r) => groupOf(step, r, reportDate)}
      onRowClick={(r) => router.push(registerHref(r.projectId, filters, {}, r.id))}
      layout="fixed"
      minTableWidth="56rem"
      scroll="page"
      stacked
      pagination={data.totalPages > 1 ? { page: data.page, pageSize: PAGE_SIZE, total: data.total, onPageChange } : undefined}
    />
  );
}
