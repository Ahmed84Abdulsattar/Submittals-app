import type { Issue, IssueType, ProjectSummary } from '@innovo/contracts';
import { formatDate, type Column } from '@innovo/ui';
import { issuesMessages as m } from '../messages';
import { IssueStatusTag } from './issue-status-tag';

const c = m.table.columns;
const EMPTY = <span className="text-fg-muted" aria-label={m.table.notSet}>–</span>;

type NamedProject = Pick<ProjectSummary, 'id' | 'code' | 'name'>;

/**
 * Up to two lines, then an ellipsis: free text never sets the width of the table. The whole text is in the issue's
 * drawer (no hover-only tooltip, which keyboard and touch cannot reach).
 */
const shortText = (id: string, header: string, width: string, read: (r: Issue) => string | null): Column<Issue> => ({
  id,
  header,
  width,
  wrap: true,
  clamp: 2,
  cell: (r) => <span className="wrap-anywhere">{read(r) || EMPTY}</span>,
});

/** Long text: up to three lines, sharing the free width with the title. */
const longText = (id: string, header: string, read: (r: Issue) => string | null): Column<Issue> => ({
  id,
  header,
  wrap: true,
  clamp: 3,
  cell: (r) => <span className="wrap-anywhere">{read(r) || EMPTY}</span>,
});

/** The title, the codes of the projects the issue names (those the reader can open) and how many submittals it affects. */
function TitleCell({ issue, projects }: { issue: Issue; projects: readonly NamedProject[] }) {
  const named = projects.filter((p) => issue.projectIds.includes(p.id));
  return (
    <>
      <span className="font-medium wrap-anywhere">{issue.title}</span>
      {named.length > 0 && (
        <span className="line-clamp-2 block text-xs text-fg-muted [overflow-wrap:anywhere]">
          {named.map((p) => p.code).join(', ')}
        </span>
      )}
      {issue.submittals.length > 0 && <span className="block text-xs text-fg-muted">{m.table.affects(issue.submittals.length)}</span>}
    </>
  );
}

const common = (projects: readonly NamedProject[]): readonly Column<Issue>[] => [
  { id: 'title', header: c.title, sortable: true, wrap: true, cell: (r) => <TitleCell issue={r} projects={projects} /> },
  shortText('buildings', c.buildings, '6.5rem', (r) => r.buildingCodes.join(', ')),
  { id: 'status', header: c.status, sortable: true, width: '7.75rem', cell: (r) => <IssueStatusTag status={r.status} /> },
];

const CONCERN: readonly Column<Issue>[] = [
  shortText('actionBy', c.actionBy, '9rem', (r) => r.actionBy),
  {
    id: 'targetDate',
    header: c.targetDate,
    sortable: true,
    width: '8.25rem',
    // "15 Dec 2026" like every other date in the app (the ISO "2026-12-15" read as raw data; audit 2026-11-23).
    cell: (r) => (r.targetDate ? formatDate(r.targetDate) : EMPTY),
  },
  longText('suggestion', c.suggestion, (r) => r.suggestion),
];

const IMPACT: readonly Column<Issue>[] = [
  shortText('letter', c.letter, '7rem', (r) => r.letterReference),
  shortText('eiNo', c.eiNo, '5.5rem', (r) => r.eiNo),
  { ...shortText('risk', c.risk, '5.5rem', (r) => r.risk), sortable: true },
  longText('activities', c.activities, (r) => r.affectedActivities),
  shortText('originator', c.originator, '7rem', (r) => r.originator),
];

/** The columns of a sheet. All but the title and the long text have a width, so both sheets fit a 1366 px laptop. */
export const issueColumns = (type: IssueType, projects: readonly NamedProject[]): readonly Column<Issue>[] => [
  ...common(projects),
  ...(type === 'IMPACT' ? IMPACT : CONCERN),
];
