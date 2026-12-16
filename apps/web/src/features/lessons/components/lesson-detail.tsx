import type { ReactNode } from 'react';
import type { Lesson } from '@innovo/contracts';
import { formatDateTime } from '@/shared/kpi';
import type { LessonControls } from '../lib/controls';
import { highlight } from '../lib/highlight';
import { lessonsMessages as m } from '../messages';
import { LessonActions } from './lesson-actions';
import { ProposedChange } from './proposed-change';
import { ReviewNote } from './review-note';

interface LessonDetailProps {
  lesson: Lesson;
  /** The search term, marked in the text. */
  query: string;
  controls: LessonControls;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h4 className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-fg-muted">
        {title}
      </h4>
      <p className="whitespace-pre-wrap text-[0.9375rem] leading-6">{children}</p>
    </section>
  );
}

/** Who approved the text shown and when; before that, when it was submitted or last changed. */
function lastStep(lesson: Lesson): string {
  const { status, reviewedBy, reviewedAt, submittedAt } = lesson;
  if (status === 'APPROVED' && reviewedBy !== null && reviewedAt !== null)
    return m.detail.approved(reviewedBy.name, formatDateTime(reviewedAt));
  if (status === 'IN_REVIEW' && submittedAt !== null) return m.detail.submitted(formatDateTime(submittedAt));
  return m.detail.updated(formatDateTime(lesson.updatedAt));
}

function returnedBy({ reviewedBy, reviewedAt }: Lesson): string | undefined {
  if (reviewedBy === null || reviewedAt === null) return undefined;
  return m.review.noteBy(reviewedBy.name, formatDateTime(reviewedAt));
}

/**
 * The full lesson, read in place inside its row (v4 14.3 Lessons: no drawer, no modal): the reviewer's note on a returned
 * one, what happened, the whole recommendation, the proposed change, the last review step and the viewer's actions.
 */
export function LessonDetail({ lesson, query, controls }: LessonDetailProps) {
  return (
    <div className="space-y-4 pt-3">
      {lesson.reviewNote !== null && <ReviewNote note={lesson.reviewNote} by={returnedBy(lesson)} />}
      <Section title={m.detail.description}>{highlight(lesson.description, query)}</Section>
      <Section title={m.detail.recommendation}>{highlight(lesson.recommendation, query)}</Section>
      {lesson.pendingChange !== null && <ProposedChange lesson={lesson} change={lesson.pendingChange} />}
      <p className="text-caption text-fg-muted">{lastStep(lesson)}</p>
      <LessonActions lesson={lesson} controls={controls} />
    </div>
  );
}
