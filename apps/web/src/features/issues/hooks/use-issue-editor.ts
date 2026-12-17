'use client';

import { useState } from 'react';
import { IssueUpdateSchema, type Issue } from '@innovo/contracts';
import { useToast } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { issuesMessages as m } from '../messages';
import { toDraft, toPatch, type DraftKey, type IssueDraft } from '../lib/draft';
import { useUpdateIssue } from './use-issues';

export type FieldErrors = Partial<Record<DraftKey, string>>;

type Checked = { errors: FieldErrors; patch: ReturnType<typeof toPatch> | null };

/** Client-side checks with the same Zod schema as the API, plus the required title. */
function check(issue: Issue, draft: IssueDraft): Checked {
  const errors: FieldErrors = {};
  if (draft.title.trim() === '') errors.title = m.editor.titleRequired;
  const patch = toPatch(issue, draft);
  const parsed = IssueUpdateSchema.safeParse(patch);
  if (!parsed.success && Object.keys(patch).length > 0) {
    for (const problem of parsed.error.issues) {
      errors[String(problem.path[0]) as DraftKey] ??= problem.message;
    }
  }
  return { errors, patch: Object.keys(errors).length === 0 ? patch : null };
}

/** Field messages sent by the API (`errors[].path`), keyed like the form. */
export function apiFieldErrors(error: unknown): FieldErrors {
  const result: FieldErrors = {};
  if (error instanceof ApiError) {
    for (const problem of error.problem?.errors ?? []) {
      result[problem.path.split('.')[0] as DraftKey] ??= problem.message;
    }
  }
  return result;
}

/** State and save action of the issue edit form. */
export function useIssueEditor(issue: Issue, onSaved: () => void) {
  const toast = useToast();
  const update = useUpdateIssue();
  const [draft, setDraft] = useState(() => toDraft(issue));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);

  const onError = (error: unknown) => {
    const fromApi = apiFieldErrors(error);
    setErrors(fromApi);
    if (Object.keys(fromApi).length === 0) setNotice(m.editor.saveFailed);
  };

  const save = () => {
    const checked = check(issue, draft);
    setErrors(checked.errors);
    if (!checked.patch) return;
    if (Object.keys(checked.patch).length === 0) {
      setNotice(m.editor.nothingChanged);
      return;
    }
    setNotice(null);
    const onSuccess = () => {
      toast.show({ tone: 'success', title: m.editor.saved });
      onSaved();
    };
    update.mutate({ issueId: issue.id, input: checked.patch }, { onSuccess, onError });
  };

  const change = (key: DraftKey, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    // The message was about the text as it was: it goes once the field is edited.
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  return { draft, errors, notice, saving: update.isPending, change, save };
}
