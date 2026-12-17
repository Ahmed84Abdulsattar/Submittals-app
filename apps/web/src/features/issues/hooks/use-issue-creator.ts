'use client';

import { useState } from 'react';
import { IssueCreateSchema, type IssueType } from '@innovo/contracts';
import { useToast } from '@innovo/ui';
import { issuesMessages as m } from '../messages';
import { emptyDraft, toCreate, type DraftKey } from '../lib/draft';
import { apiFieldErrors, type FieldErrors } from './use-issue-editor';
import { useCreateIssue } from './use-issues';

/** Same Zod schema as the API, plus the required title (blank text is not a value). */
function check(type: IssueType, draft: ReturnType<typeof emptyDraft>): FieldErrors {
  const errors: FieldErrors = {};
  if (draft.title.trim() === '') errors.title = m.editor.titleRequired;
  const parsed = IssueCreateSchema.safeParse(toCreate(type, draft));
  if (!parsed.success) {
    for (const problem of parsed.error.issues) {
      errors[String(problem.path[0]) as DraftKey] ??= problem.message;
    }
  }
  return errors;
}

/** State and save action of the "New issue" form. */
export function useIssueCreator(type: IssueType, onCreated: () => void) {
  const toast = useToast();
  const create = useCreateIssue();
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);

  const onError = (error: unknown) => {
    const fromApi = apiFieldErrors(error);
    setErrors(fromApi);
    if (Object.keys(fromApi).length === 0) setNotice(m.editor.createFailed);
  };
  const save = () => {
    const found = check(type, draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setNotice(null);
    const onSuccess = () => {
      toast.show({ tone: 'success', title: m.editor.created });
      onCreated();
    };
    create.mutate(toCreate(type, draft), { onSuccess, onError });
  };
  const change = (key: DraftKey, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    // The message was about the text as it was: it goes once the field is edited.
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  return { draft, errors, notice, saving: create.isPending, change, save };
}
