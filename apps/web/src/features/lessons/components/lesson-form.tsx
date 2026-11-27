'use client';

import { useState } from 'react';
import { MAX_LESSON_TEXT, type Lesson } from '@innovo/contracts';
import { Button, DatePicker, Input, Modal, Textarea, useToast } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { useCreateLesson, useUpdateLesson } from '../hooks/use-lessons';
import { checkDraft, draftOf, emptyDraft, type DraftErrors, type DraftKey, type LessonDraft } from '../lib/draft';
import { lessonsMessages as m } from '../messages';

/** A new lesson, or one to edit. Lessons are company-wide (D46): no project field. */
export type FormTarget = { kind: 'create' } | { kind: 'edit'; lesson: Lesson };

interface LessonFormProps {
  target: FormTarget | null;
  onClose: () => void;
}

const FORM_ID = 'lesson-form';
const today = () => new Date().toISOString().slice(0, 10);

function apiErrors(error: unknown): DraftErrors {
  const result: DraftErrors = {};
  if (error instanceof ApiError) {
    for (const p of error.problem?.errors ?? []) result[p.path.split('.')[0] as DraftKey] ??= p.message;
  }
  return result;
}

/** State and save action of the form: the same Zod schema as the API, field messages from the API on a 400. */
function useLessonForm(target: FormTarget, onClose: () => void) {
  const toast = useToast();
  const create = useCreateLesson();
  const update = useUpdateLesson();
  const [draft, setDraft] = useState<LessonDraft>(() =>
    target.kind === 'edit' ? draftOf(target.lesson) : emptyDraft(today()),
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failed, setFailed] = useState(false);

  const onSuccess = () => {
    toast.show({ tone: 'success', title: m.form.saved });
    onClose();
  };
  const onError = (error: unknown) => {
    const fromApi = apiErrors(error);
    setErrors(fromApi);
    setFailed(Object.keys(fromApi).length === 0);
  };
  const save = () => {
    const checked = checkDraft(draft);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) return;
    setFailed(false);
    if (target.kind === 'edit') {
      update.mutate({ lessonId: target.lesson.id, input: checked.input }, { onSuccess, onError });
    } else {
      create.mutate(checked.input, { onSuccess, onError });
    }
  };
  const change = (key: DraftKey, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  return { draft, errors, failed, saving: create.isPending || update.isPending, change, save };
}

function Fields({ form }: { form: ReturnType<typeof useLessonForm> }) {
  const { draft, errors, saving, change } = form;
  const common = (key: DraftKey) => ({ error: errors[key], disabled: saving, required: true });
  return (
    <>
      <Input label={m.form.titleField} value={draft.title} maxLength={200} onChange={(e) => change('title', e.target.value)} {...common('title')} />
      <DatePicker label={m.form.date} value={draft.date} onChange={(v) => change('date', v)} {...common('date')} />
      <Textarea
        label={m.form.description}
        value={draft.description}
        maxLength={MAX_LESSON_TEXT}
        onChange={(e) => change('description', e.target.value)}
        {...common('description')}
      />
      <Textarea
        label={m.form.recommendation}
        value={draft.recommendation}
        maxLength={MAX_LESSON_TEXT}
        onChange={(e) => change('recommendation', e.target.value)}
        {...common('recommendation')}
      />
    </>
  );
}

function FormBody({ target, onClose }: Omit<LessonFormProps, 'target'> & { target: FormTarget }) {
  const form = useLessonForm(target, onClose);
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={target.kind === 'edit' ? m.form.editTitle : m.form.createTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={form.saving}>
            {m.form.cancel}
          </Button>
          <Button type="submit" form={FORM_ID} loading={form.saving}>
            {m.form.save}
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
        {form.failed && (
          <p role="alert" className="rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
            {m.form.saveFailed}
          </p>
        )}
        <Fields form={form} />
      </form>
    </Modal>
  );
}

/** Add / edit dialog (admins only; the page decides who sees the buttons). Remounts per target so the draft starts fresh. */
export function LessonForm({ target, onClose }: LessonFormProps) {
  if (target === null) return null;
  const key = target.kind === 'edit' ? target.lesson.id : 'new';
  return <FormBody key={key} target={target} onClose={onClose} />;
}
