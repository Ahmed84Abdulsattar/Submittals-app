'use client';

import { useEffect } from 'react';
import type { Lesson } from '@innovo/contracts';
import { lessonsMessages as m } from '../messages';
import { LessonRow } from './lesson-row';

interface LessonListProps {
  lessons: readonly Lesson[];
  /** The lesson read in place (one at a time), null when all are closed. */
  openId: string | null;
  onToggle: (lesson: Lesson) => void;
  onCollapse: () => void;
  query: string;
  canWrite: boolean;
  onEdit: (lesson: Lesson) => void;
  onDelete: (lesson: Lesson) => void;
}

/** Esc closes the open lesson and returns focus to its row (unless a dialog above it handles the key first). */
function useEscape(openId: string | null, onCollapse: () => void) {
  useEffect(() => {
    if (openId === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"]'))
        return;
      onCollapse();
      document
        .querySelector<HTMLButtonElement>(`[data-lesson-toggle="${CSS.escape(openId)}"]`)
        ?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openId, onCollapse]);
}

/** The year heading goes on the first lesson of each year (the API sends newest first). */
function yearsOf(lessons: readonly Lesson[]): (string | undefined)[] {
  return lessons.map((lesson, i) => {
    const year = lesson.date.slice(0, 4);
    return i === 0 || lessons[i - 1]?.date.slice(0, 4) !== year ? year : undefined;
  });
}

/**
 * Lessons as an editorial list (v4 14.3): one 720 px column, year headings, a date column, the takeaway in the row and
 * the full lesson read in place. One list of lessons (the year headings sit inside the first row of their year).
 */
export function LessonList({
  lessons,
  openId,
  onToggle,
  onCollapse,
  ...row
}: LessonListProps) {
  useEscape(openId, onCollapse);
  const years = yearsOf(lessons);
  return (
    <ul aria-label={m.list.label} className="max-w-[45rem]">
      {lessons.map((lesson, i) => (
        <LessonRow
          key={lesson.id}
          lesson={lesson}
          year={years[i]}
          open={openId === lesson.id}
          dimmed={openId !== null && openId !== lesson.id}
          onToggle={() => onToggle(lesson)}
          {...row}
        />
      ))}
    </ul>
  );
}
