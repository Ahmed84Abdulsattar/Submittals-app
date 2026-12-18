'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { MonthReport } from '@innovo/contracts';
import { hasReportText } from '@innovo/domain';
import { Button, Card, inlineLinkClass } from '@innovo/ui';
import { monthEndHref } from '@/shared/filters';
import { formatDateTime } from '@/shared/kpi';
import { useCan } from '@/shared/session';
import { EditNotes } from './edit-notes';
import { monthEndMessages } from './messages';
import { IssueLines, WrittenText } from './report-parts';
import { useMonthReport } from './use-month-report';

const { report: m, issues: issueMessages } = monthEndMessages;

/** Who closed it or changed the notes last, when and why. */
function LastVersion({ version }: { version: MonthReport['versions'][number] | undefined }) {
  if (version === undefined) return null;
  const line = version.trigger === 'RECLOSE' ? m.changedBy : m.by;
  return (
    <p className="text-caption text-fg-muted">
      {line(version.frozenBy?.name ?? m.system, formatDateTime(version.frozenAt))}
      {version.reason !== null && `. ${m.reason(version.reason)}`}
    </p>
  );
}

function Frozen({ report, canEdit }: { report: MonthReport; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const edit = (
    <Button size="sm" variant="secondary" icon="pencil" onClick={() => setEditing(true)}>
      {m.edit}
    </Button>
  );
  return (
    <Card title={m.heading} lift={false} actions={canEdit ? edit : undefined}>
      <div className="space-y-4">
        {hasReportText(report.text) ? (
          <WrittenText text={report.text} />
        ) : (
          <p className="text-sm text-fg-muted">{m.empty}</p>
        )}
        <h3 className="text-sm font-semibold">{issueMessages.heading}</h3>
        <IssueLines issues={report.issues} none={m.noIssues} />
        <LastVersion version={report.versions[0]} />
      </div>
      {editing && <EditNotes report={report} onDone={() => setEditing(false)} />}
    </Card>
  );
}

/**
 * The written part of a closed month on the Progress page, the same for every log of the project. While another log is
 * still open the report is a draft: admins get a link to finish it, everyone else sees nothing (the API answers 404).
 */
export function WrittenReport({ projectId, month }: { projectId: string; month: string }) {
  const report = useMonthReport(projectId, month);
  const canClose = useCan('snapshot:close');
  if (!report.data) return null;
  if (report.data.state === 'FROZEN') return <Frozen report={report.data} canEdit={canClose} />;
  return (
    <p className="text-sm">
      {report.data.versions.length > 0 ? m.reopened : m.stillOpen}{' '}
      <Link href={monthEndHref(projectId, month)} prefetch={false} className={inlineLinkClass}>
        {m.finish}
      </Link>
    </p>
  );
}
