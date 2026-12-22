'use client';

import { useState } from 'react';
import { MAX_LESSON_TEXT, type Lesson } from '@innovo/contracts';
import { Button, DatePicker, Input, Modal, Notice, Textarea, useToast } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { useToday } from '@/shared/session';
import { useCreateLesson, useProposeChange, useUpdateLesson } from '../hooks/use-lessons';
import { refusalOf } from '../lib/controls';
import { checkDraft, draftOf, emptyDraft, type DraftErrors, type DraftKey, type LessonDraft } from '../lib/draft';
import { changedFields } from '../lib/review';
import { lessonsMessages as m } from '../messages';

/** A new lesson, one to edit, or an approved one to propose a change to. Company-wide (D46): no project field. */
export type FormTarget = { kind: 'create' } | { kind: 'edit' | 'propose'; lesson: Lesson };

interface LessonFormProps {
  target: FormTarget;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = 'lesson-form';

const TEXT = {
  create: { title: m.form.createTitle, description: m.form.createDescription, save: m.form.save, saved: m.form.saved },
  edit: { title: m.form.editTitle, description: undefined, save: m.form.save, saved: m.form.saved },
  propose: { title: m.form.proposeTitle, description: m.form.proposeDescription, save: m.form.send, saved: m.form.sent },
} as const;

/** A proposal starts from the viewer's own pending change when there is one, else from the approved text. */
function firstDraft(target: FormTarget, today: string): LessonDraft {
  if (target.kind === 'create') return emptyDraft(today);
  return draftOf((target.kind === 'propose' ? target.lesson.pendingChange : null) ?? target.lesson);
}

function apiErrors(error: unknown): DraftErrors {
  const result: DraftErrors = {};
  if (error instanceof ApiError) {
    for (const p of error.problem?.errors ?? []) result[p.path.split('.')[0] as DraftKey] ??= p.message;
  }
  return result;
}

/** State and save action of the form: the same Zod schema as the API, field messages from the API on a 400. */
function useLessonForm(target: FormTarget, onSaved: () => void) {
  const toast = useToast();
  const create = useCreateLesson();
  const update = useUpdateLesson();
  const propose = useProposeChange();
  const today = useToday();
  const [draft, setDraft] = useState<LessonDraft>(() => firstDraft(target, today));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failure, setFailure] = useState<string>();

  const onSuccess = () => {
    toast.show({ tone: 'success', title: TEXT[target.kind].saved });
    onSaved();
  };
  const onError = (error: unknown) => {
    const refusal = refusalOf(error);
    const fromApi = refusal === undefined ? apiErrors(error) : {};
    setErrors(fromApi);
    setFailure(Object.keys(fromApi).length === 0 ? (refusal ?? m.form.saveFailed) : undefined);
  };
  const save = () => {
    const checked = checkDraft(draft);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) return;
    const { input } = checked;
    const unchanged = target.kind === 'propose' && changedFields(target.lesson, input).length === 0;
    setFailure(unchanged ? m.form.nothingChanged : undefined);
    if (unchanged) return;
    if (target.kind === 'create') return create.mutate(input, { onSuccess, onError });
    const send = target.kind === 'edit' ? update : propose;
    send.mutate({ lessonId: target.lesson.id, input }, { onSuccess, onError });
  };
  const change = (key: DraftKey, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    // The message was about the text as it was: it goes once the field is edited.
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const saving = create.isPending || update.isPending || propose.isPending;
  return { draft, errors, failure, saving, change, save };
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

function FormFooter({ saving, saveLabel, onClose }: { saving: boolean; saveLabel: string; onClose: () => void }) {
  return (
    <>
      <Button variant="secondary" onClick={onClose} disabled={saving}>
        {m.form.cancel}
      </Button>
      <Button type="submit" form={FORM_ID} loading={saving}>
        {saveLabel}
      </Button>
    </>
  );
}

/** New lesson, edit and propose-a-change dialog (writers only; the page decides who sees the buttons). */
export function LessonForm({ target, onClose, onSaved }: LessonFormProps) {
  const form = useLessonForm(target, onSaved);
  const text = TEXT[target.kind];
  return (
    <Modal
      open
      busy={form.saving}
      onClose={onClose}
      size="lg"
      title={text.title}
      description={text.description}
      footer={<FormFooter saving={form.saving} saveLabel={text.save} onClose={onClose} />}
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
        {form.failure !== undefined && (
          <Notice tone="danger" role="alert">
            {form.failure}
          </Notice>
        )}
        <Fields form={form} />
      </form>
    </Modal>
  );
}
