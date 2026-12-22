import Link from 'next/link';
import { ISSUE_STATUS_LABELS, type Issue } from '@innovo/contracts';
import { ErrorState, Tag, formatDate } from '@innovo/ui';
import { busyMessageOf } from '@/shared/api';
import { useSubmittalIssues } from '../hooks/use-submittals';
import { registerMessages } from '../messages';
import { PanelSkeleton } from './panel-skeleton';

const text = registerMessages.issues;

function IssueItem({ issue }: { issue: Issue }) {
  const closed = issue.status === 'CLOSED';
  const facts = [text.types[issue.type], issue.actionBy && text.actionBy(issue.actionBy), issue.targetDate && text.target(formatDate(issue.targetDate))];
  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{issue.title}</span>
        <Tag tone={closed ? 'approved' : 'notSubmitted'} icon={closed ? 'check-circle' : 'alert'}>
          {ISSUE_STATUS_LABELS[issue.status]}
        </Tag>
      </div>
      <span className="text-fg-muted">{facts.filter(Boolean).join(' · ')}</span>
      {issue.resolution && <p className="m-0 whitespace-pre-line text-pretty">{issue.resolution}</p>}
    </li>
  );
}

/** The issues that name this submittal, whichever of its revisions is open (ADR-0017 A2). They are written on the Issues page. */
export function IssuesPanel({ submittalId }: { submittalId: string }) {
  const { data, isPending, isError, error, refetch } = useSubmittalIssues(submittalId);
  if (isPending) return <PanelSkeleton label={text.loading} />;
  if (isError) return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error) ?? text.loadFailedMessage} onRetry={() => void refetch()} />;
  return (
    <div className="flex flex-col gap-3">
      {data.items.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.none}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.items.map((issue) => (
            <IssueItem key={issue.id} issue={issue} />
          ))}
        </ul>
      )}
      <Link href="/issues" className="self-start text-sm font-medium underline underline-offset-2">
        {text.openIssues}
      </Link>
    </div>
  );
}
