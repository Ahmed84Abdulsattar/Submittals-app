import { CreateLessonSchema, type CreateLesson } from '@innovo/contracts';
import { lessonsMessages as m } from '../messages';

export interface LessonDraft {
  title: string;
  date: string;
  description: string;
  recommendation: string;
}

export type DraftKey = keyof LessonDraft;
export type DraftErrors = Partial<Record<DraftKey, string>>;

export const emptyDraft = (today: string): LessonDraft => ({
  title: '',
  date: today,
  description: '',
  recommendation: '',
});

/** The text of a lesson, or of a proposed change, to start editing from. */
export const draftOf = (lesson: CreateLesson): LessonDraft => ({
  title: lesson.title,
  date: lesson.date,
  description: lesson.description,
  recommendation: lesson.recommendation,
});

export type Checked = { ok: true; input: CreateLesson } | { ok: false; errors: DraftErrors };

/** Checks the draft with the API's own Zod schema. Lessons are company-wide (D46): no project to choose. */
export function checkDraft(draft: LessonDraft): Checked {
  const errors: DraftErrors = {};
  const { title, date, description, recommendation } = draft;
  const parsed = CreateLessonSchema.safeParse({ title, date, description, recommendation });
  if (!parsed.success) {
    for (const problem of parsed.error.issues) {
      const key = String(problem.path[0]) as DraftKey;
      const empty = problem.code === 'too_small' || key === 'date';
      errors[key] ??= empty ? m.form.required(key) : problem.message;
    }
  }
  if (!parsed.success) return { ok: false, errors };
  return { ok: true, input: parsed.data };
}
