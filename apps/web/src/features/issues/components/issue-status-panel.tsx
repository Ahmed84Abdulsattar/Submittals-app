'use client';

import { useId } from 'react';
import type { Issue } from '@innovo/contracts';
import { Button, Icon } from '@innovo/ui';
import { useIssueStatus } from '../hooks/use-issue-status';
import { issuesMessages as m } from '../messages';
import { IssueStatusTag } from './issue-status-tag';

interface IssueStatusPanelProps {
  issue: Issue;
  canEdit: boolean;
}

/**
 * The status of the open issue and its one action (D57): "Close issue" while Open or Reopened, "Reopen issue" when
 * Closed. No free-text status. A refusal shows the server's sentence; a viewer sees the tag only.
 */
export function IssueStatusPanel({ issue, canEdit }: IssueStatusPanelProps) {
  const labelId = useId();
  const state = useIssueStatus(issue);
  return (
    <div className="mb-4 flex flex-col gap-2">
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap items-center gap-3">
        <span id={labelId} className="text-sm font-medium">
          {m.status.label}
        </span>
        <span aria-live="polite">
          <IssueStatusTag status={state.status} />
        </span>
        {canEdit && (
          <Button
            variant="secondary"
            size="sm"
            icon={state.action === 'close' ? 'check' : 'history'}
            loading={state.pending}
            onClick={state.run}
            className="ms-auto"
          >
            {state.action === 'close' ? m.status.close : m.status.reopen}
          </Button>
        )}
      </div>
      {state.error && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
          <Icon name="alert" size={20} className="shrink-0" />
          <span>{state.error}</span>
        </p>
      )}
    </div>
  );
}
