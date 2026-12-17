import Link from 'next/link';
import type { MonthCheck, MonthFigure, MonthReport, MonthReportIssue, MonthReportLog, MonthReportText } from '@innovo/contracts';
import { endOfMonth } from '@innovo/domain';
import { Card, DataTable, Icon, formatRate, inlineLinkClass, type Column } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { formatDate, formatMonth } from '@/shared/kpi';
import { formatCount } from '@/shared/project';
import { formatChange } from '../lib/month-change';
import { monthEndMessages } from './messages';

const { figures, checks, issues: issueText, text: textMessages } = monthEndMessages;

type Tiles = NonNullable<MonthReportLog['tiles']>;

/** The figure, and under it how much it moved since the closed month before. A closed log has no live figure: a dash. */
function FigureCell({ log, id, shown }: { log: MonthReportLog; id: MonthFigure['id']; shown: string }) {
  const figure = log.change?.figures.find((f) => f.id === id);
  const moved = figure && log.tiles ? formatChange(figure, figures.noChange) : null;
  return (
    <>
      {shown}
      {moved !== null && <span className="block whitespace-nowrap text-caption text-fg-muted">{moved}</span>}
    </>
  );
}

function LogName({ log }: { log: MonthReportLog }) {
  return (
    <>
      {logTypeLabel(log.logType)}
      {log.closedVersion !== null && (
        <span className="block text-caption text-fg-muted">{figures.closed(log.closedVersion)}</span>
      )}
      {log.tiles && log.change && (
        <span className="block whitespace-nowrap text-caption text-fg-muted">{figures.since(formatMonth(log.change.previousMonth))}</span>
      )}
    </>
  );
}

const figureColumn = (id: MonthFigure['id'], header: string, read: (tiles: Tiles) => string): Column<MonthReportLog> => ({
  id,
  header,
  align: 'end',
  cell: (log) => <FigureCell {...{ log, id }} shown={log.tiles ? read(log.tiles) : '–'} />,
});

const columns: readonly Column<MonthReportLog>[] = [
  { id: 'log', header: figures.log, className: 'min-w-32', cell: (log) => <LogName log={log} /> },
  figureColumn('TOTAL', figures.total, (t) => formatCount(t.total)),
  figureColumn('APPROVED', figures.approved, (t) => formatCount(t.approved.count)),
  figureColumn('UNDER_REVIEW', figures.underReview, (t) => formatCount(t.underReview.count)),
  figureColumn('REVISE_OR_REJECTED', figures.reviseOrRejected, (t) => formatCount(t.reviseOrRejected.count)),
  figureColumn('OVERDUE', figures.overdue, (t) => formatCount(t.overdue.count)),
  figureColumn('APPROVAL_RATE', figures.approvalRate, (t) => formatRate(t.approved.rate)),
];

/** What confirming freezes, one row per log (logs are never added up, D40). */
export function DraftFigures({ logs, month }: Pick<MonthReport, 'logs' | 'month'>) {
  return (
    <Card title={figures.heading} headingLevel={3} description={figures.asAt(formatDate(endOfMonth(month)))} flush lift={false}>
      <DataTable density="compact" stacked caption={figures.caption} columns={columns} rows={logs} getRowId={(log) => log.logType} />
    </Card>
  );
}

function CheckLine({ check }: { check: MonthCheck }) {
  const wording = checks.items[check.id];
  const log = check.logType === null ? '' : logTypeLabel(check.logType);
  const optional = check.id === 'REPORT_WRITTEN';
  // Conflicts are the Technical Manager's: nothing to open for who closes the month.
  const fixable = !check.ok && !optional && check.id !== 'NO_CONFLICTS';
  const open = optional ? checks.optional : checks.look;
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon name={check.ok ? 'check-circle' : optional ? 'info' : 'alert'} size={20} className="mt-px shrink-0" />
      <span className="min-w-0">
        <span className="sr-only">{check.ok ? checks.good : open} </span>
        {check.ok ? wording.ok(log) : wording.warn(check.count ?? 0, log)}{' '}
        {fixable && (
          <Link href="/import" className={inlineLinkClass}>
            {checks.open}
          </Link>
        )}
      </span>
    </li>
  );
}

/** The open checks first: they are what needs reading before confirming. */
export function Checklist({ items }: { items: readonly MonthCheck[] }) {
  const ordered = [...items].sort((a, b) => Number(a.ok) - Number(b.ok));
  return (
    <Card title={checks.heading} headingLevel={3} lift={false}>
      <ul className="list-none space-y-2 p-0">
        {ordered.map((c) => (
          <CheckLine key={`${c.id}-${c.logType ?? ''}`} check={c} />
        ))}
      </ul>
    </Card>
  );
}

function IssueLine({ issue }: { issue: MonthReportIssue }) {
  const raised = issueText.raised(formatDate(issue.raisedOn));
  const dates = issue.closedOn === null ? raised : `${raised}, ${issueText.closed(formatDate(issue.closedOn))}`;
  return (
    <li className="space-y-1 text-sm">
      <p className="font-medium">{issue.title}</p>
      <p className="text-caption text-fg-muted">{issue.category === null ? dates : `${issue.category} · ${dates}`}</p>
      {issue.resolution && <p className="whitespace-pre-line">{`${issueText.resolution}: ${issue.resolution}`}</p>}
      {issue.actionsTaken && <p className="whitespace-pre-line">{`${issueText.actions}: ${issue.actionsTaken}`}</p>}
    </li>
  );
}

export function IssueLines({ issues, none }: { issues: readonly MonthReportIssue[]; none: string }) {
  if (issues.length === 0) return <p className="text-sm text-fg-muted">{none}</p>;
  return (
    <ul className="list-none space-y-4 p-0">
      {issues.map((i) => (
        <IssueLine key={i.id} issue={i} />
      ))}
    </ul>
  );
}

export const TEXT_KEYS = ['technicalIssues', 'actionsTaken', 'impactNotes'] as const satisfies readonly (keyof MonthReportText)[];

/** The notes as read-only text, only the parts that were written. */
export function WrittenText({ text }: { text: MonthReportText }) {
  return (
    <>
      {TEXT_KEYS.filter((key) => text[key].trim() !== '').map((key) => (
        <div key={key} className="space-y-1">
          <h3 className="text-sm font-semibold">{textMessages.fields[key]}</h3>
          <p className="max-w-prose whitespace-pre-line text-sm">{text[key]}</p>
        </div>
      ))}
    </>
  );
}
