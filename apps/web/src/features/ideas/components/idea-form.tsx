'use client';

import { useState } from 'react';
import { MAX_IDEA_CATEGORY, MAX_IDEA_TEXT, type Idea } from '@innovo/contracts';
import { Button, Input, Modal, Textarea, useToast } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { useSaveIdea } from '../hooks/use-ideas';
import { checkDraft, draftOf, emptyDraft, type DraftErrors, type DraftKey, type IdeaDraft } from '../lib/draft';
import { reasonOf } from '../lib/reason';
import { ideasMessages as m } from '../messages';

/** A new idea, or one to edit. */
export type FormTarget = { kind: 'create' } | { kind: 'edit'; idea: Idea };

const FORM_ID = 'idea-form';

/** Field messages of a 400 answer. */
function apiErrors(error: unknown): DraftErrors {
  const result: DraftErrors = {};
  if (error instanceof ApiError && error.status === 400)
    for (const p of error.problem?.errors ?? []) result[p.path.split('.')[0] as DraftKey] ??= p.message;
  return result;
}

/** State and save action of the form: the same Zod schema as the API, field messages from the API on a 400. */
function useIdeaForm(target: FormTarget, onClose: () => void) {
  const toast = useToast();
  const saving = useSaveIdea();
  const idea = target.kind === 'edit' ? target.idea : null;
  const [draft, setDraft] = useState<IdeaDraft>(() => (idea === null ? emptyDraft : draftOf(idea)));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const save = () => {
    const checked = checkDraft(draft);
    setErrors(checked.ok ? {} : checked.errors);
    setFailure(null);
    if (!checked.ok) return;
    saving.mutate(
      { ideaId: idea?.id ?? null, input: checked.input },
      {
        onSuccess: () => {
          toast.show({ tone: 'success', title: idea === null ? m.form.posted : m.form.saved });
          onClose();
        },
        onError: (error) => {
          const fromApi = apiErrors(error);
          setErrors(fromApi);
          setFailure(Object.keys(fromApi).length === 0 ? reasonOf(error, m.form.saveFailed) : null);
        },
      },
    );
  };
  const change = (key: DraftKey, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  return { draft, errors, failure, saving: saving.isPending, change, save };
}

function Fields({ form }: { form: ReturnType<typeof useIdeaForm> }) {
  const { draft, errors, saving, change } = form;
  const common = (key: DraftKey) => ({ error: errors[key], disabled: saving });
  return (
    <>
      <Input label={m.form.titleField} value={draft.title} maxLength={200} required onChange={(e) => change('title', e.target.value)} {...common('title')} />
      <Textarea
        label={m.form.description}
        value={draft.description}
        maxLength={MAX_IDEA_TEXT}
        required
        onChange={(e) => change('description', e.target.value)}
        {...common('description')}
      />
      <Input
        label={m.form.category}
        hint={m.form.categoryHint}
        value={draft.category}
        maxLength={MAX_IDEA_CATEGORY}
        onChange={(e) => change('category', e.target.value)}
        {...common('category')}
      />
    </>
  );
}

function FormBody({ target, onClose }: { target: FormTarget; onClose: () => void }) {
  const form = useIdeaForm(target, onClose);
  const editing = target.kind === 'edit';
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={editing ? m.form.editTitle : m.form.createTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={form.saving}>
            {m.form.cancel}
          </Button>
          <Button type="submit" form={FORM_ID} loading={form.saving}>
            {editing ? m.form.save : m.form.post}
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          form.save();
        }}
      >
        {form.failure !== null && (
          <p role="alert" className="rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
            {form.failure}
          </p>
        )}
        <Fields form={form} />
      </form>
    </Modal>
  );
}

/** Post / edit dialog (the page decides who sees the buttons). Remounts per target so the draft starts fresh. */
export function IdeaForm({ target, onClose }: { target: FormTarget | null; onClose: () => void }) {
  if (target === null) return null;
  return <FormBody key={target.kind === 'edit' ? target.idea.id : 'new'} target={target} onClose={onClose} />;
}
