import type { ReactNode } from 'react';
import { Button } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { formatDateTime } from '@/shared/kpi';
import { highlight } from '../lib/highlight';
import { lessonsMessages as m } from '../messages';

interface LessonDetailProps {
  lesson: Lesson;
  /** The search term, marked in the text. */
  query: string;
  /** Admins only (`lessons:write`): Edit and Delete under the lesson. */
  canWrite: boolean;
  onEdit: (lesson: Lesson) => void;
  onDelete: (lesson: Lesson) => void;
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

/**
 * The full lesson, read in place inside its row (v4 14.3 Lessons: no drawer, no modal): what happened, the whole
 * recommendation, when it was last updated and, for admins, Edit and Delete.
 */
export function LessonDetail({ lesson, query, canWrite, onEdit, onDelete }: LessonDetailProps) {
  return (
    <div className="space-y-4 pt-3">
      <Section title={m.detail.description}>{highlight(lesson.description, query)}</Section>
      <Section title={m.detail.recommendation}>{highlight(lesson.recommendation, query)}</Section>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-caption text-fg-muted">
          {m.detail.updated(formatDateTime(lesson.updatedAt))}
        </p>
        {canWrite && (
          <div className="ms-auto flex gap-2">
            <Button size="sm" variant="secondary" icon="pencil" onClick={() => onEdit(lesson)}>
              {m.edit}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onDelete(lesson)}>
              {m.delete}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
