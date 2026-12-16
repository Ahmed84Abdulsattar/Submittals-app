import { useId } from 'react';
import type { Lesson, LessonChange } from '@innovo/contracts';
import { formatDate, formatDateTime } from '@/shared/kpi';
import { changedFields, type FieldChange } from '../lib/review';
import { lessonsMessages as m } from '../messages';
import { LessonStatusTag } from './lesson-status-tag';
import { ReviewNote } from './review-note';

const shown = ({ field }: FieldChange, value: string): string => (field === 'date' ? formatDate(value) : value);

/** One changed field: the approved and the proposed text under their own labels, so the difference is not colour alone. */
function ChangedField({ change }: { change: FieldChange }) {
  return (
    <div className="space-y-2">
      <h5 className="text-sm font-semibold">{m.change.fields[change.field]}</h5>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 border-s-2 border-terminated ps-3">
          <dt className="text-caption text-fg-muted">{m.change.current}</dt>
          <dd className="whitespace-pre-wrap break-words text-sm leading-6">{shown(change, change.from)}</dd>
        </div>
        <div className="min-w-0 border-s-2 border-approved ps-3">
          <dt className="text-caption font-semibold">{m.change.proposed}</dt>
          <dd className="whitespace-pre-wrap break-words text-sm leading-6">{shown(change, change.to)}</dd>
        </div>
      </dl>
    </div>
  );
}

/** The pending change of an approved lesson, for its proposer and the reviewers (the API sends it to nobody else). */
export function ProposedChange({ lesson, change }: { lesson: Lesson; change: LessonChange }) {
  const titleId = useId();
  const fields = changedFields(lesson, change);
  return (
    <section aria-labelledby={titleId} className="space-y-4 rounded-xl border border-hair p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 id={titleId} className="text-[0.9375rem] font-semibold">
          {m.change.title}
        </h4>
        <LessonStatusTag status={change.status} />
        <span className="text-caption text-fg-muted">
          {m.change.by(change.proposedBy.name, formatDateTime(change.proposedAt))}
        </span>
      </div>
      {change.reviewNote !== null && <ReviewNote note={change.reviewNote} />}
      {fields.length === 0 && <p className="text-sm">{m.change.none}</p>}
      {fields.map((field) => (
        <ChangedField key={field.field} change={field} />
      ))}
    </section>
  );
}
