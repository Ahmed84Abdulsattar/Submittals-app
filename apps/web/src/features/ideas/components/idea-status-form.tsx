'use client';

import { useId, useState } from 'react';
import { IDEA_STATUSES, IDEA_STATUS_LABELS, MAX_IDEA_STATUS_NOTE, type Idea } from '@innovo/contracts';
import { Button, Select, Textarea, useToast } from '@innovo/ui';
import { useSetIdeaStatus } from '../hooks/use-ideas';
import { reasonOf } from '../lib/reason';
import { ideasMessages as m } from '../messages';

const OPTIONS = IDEA_STATUSES.map((value) => ({ value, label: IDEA_STATUS_LABELS[value] }));

/** The draft (status and note) and its save action; nothing is sent while it equals what is stored. */
function useStatusForm(idea: Idea) {
  const toast = useToast();
  const review = useSetIdeaStatus(() => toast.show({ tone: 'success', title: m.status.saved }));
  const [status, setStatus] = useState(idea.status);
  const [note, setNote] = useState(idea.statusNote ?? '');
  const text = note.trim();
  const unchanged = status === idea.status && text === (idea.statusNote ?? '');
  const save = () => {
    if (unchanged) return;
    review.mutate(
      { ideaId: idea.id, input: { status, note: text === '' ? null : text } },
      { onError: (error) => toast.show({ tone: 'error', title: reasonOf(error, m.status.failed) }) },
    );
  };
  return { status, setStatus, note, setNote, unchanged, saving: review.isPending, save };
}

/** Admins only (`ideas:review`): the status and the note everyone reads on the idea. */
export function IdeaStatusForm({ idea }: { idea: Idea }) {
  const headingId = useId();
  const form = useStatusForm(idea);
  return (
    <form
      noValidate
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-xl border border-hair p-3"
      onSubmit={(e) => {
        e.preventDefault();
        form.save();
      }}
    >
      <h3 id={headingId} className="text-sm font-semibold">
        {m.status.group}
      </h3>
      <Select
        label={m.status.field}
        options={OPTIONS}
        value={form.status}
        disabled={form.saving}
        onChange={(e) => form.setStatus(IDEA_STATUSES.find((s) => s === e.target.value) ?? idea.status)}
      />
      <Textarea
        label={m.status.note}
        hint={m.status.noteHint}
        value={form.note}
        rows={2}
        maxLength={MAX_IDEA_STATUS_NOTE}
        disabled={form.saving}
        onChange={(e) => form.setNote(e.target.value)}
      />
      <div>
        <Button type="submit" size="sm" variant="secondary" loading={form.saving} disabled={form.unchanged}>
          {m.status.save}
        </Button>
      </div>
    </form>
  );
}
