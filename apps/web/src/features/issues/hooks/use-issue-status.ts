'use client';

import { useState } from 'react';
import type { Issue, IssueStatus } from '@innovo/contracts';
import { canChangeIssueStatus, nextIssueStatus, type IssueStatusAction } from '@innovo/domain';
import { useToast } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { issuesMessages as m } from '../messages';
import { useUpdateIssue } from './use-issues';

/** The one action offered for a status: Close (Open, Reopened) or Reopen (Closed); the rule lives in packages/domain. */
export function statusActionOf(status: IssueStatus): IssueStatusAction {
  return canChangeIssueStatus(status, 'close') ? 'close' : 'reopen';
}

/** The server's own sentence when it refuses (e.g. 422 ISSUE_STATUS_TRANSITION_NOT_ALLOWED), else a generic one. */
function refusalOf(error: unknown): string {
  return error instanceof ApiError ? error.reason.message : m.status.failed;
}

/**
 * Status of the issue open in the drawer and its Close / Reopen action (D57). The action is its own PATCH with only
 * `status`, so unsaved edits in the form stay as they are; the drawer stays open and shows the new status.
 */
export function useIssueStatus(issue: Issue) {
  const toast = useToast();
  const update = useUpdateIssue();
  const [status, setStatus] = useState<IssueStatus>(issue.status);
  const [error, setError] = useState<string | null>(null);
  const action = statusActionOf(status);

  const run = () => {
    setError(null);
    const next = nextIssueStatus(status, action);
    const onSuccess = (saved: Issue) => {
      setStatus(saved.status);
      toast.show({ tone: 'success', title: action === 'close' ? m.status.closed : m.status.reopened });
    };
    update.mutate({ issueId: issue.id, input: { status: next } }, { onSuccess, onError: (e) => setError(refusalOf(e)) });
  };
  return { status, action, error, pending: update.isPending, run };
}
