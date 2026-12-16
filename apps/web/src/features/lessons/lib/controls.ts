import type { Lesson } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import type { LessonViewer } from './review';

/** A step done at once, without a dialog. */
export type LessonStep = 'submit' | 'approve';

/** The dialog that is open: the form (new, edit, propose), the return note, or a confirmation. */
export type LessonDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit' | 'propose' | 'return' | 'withdraw' | 'delete'; readonly lesson: Lesson };
export type LessonDialogKind = Exclude<LessonDialog['kind'], 'create'>;

/** What the rows need from the page: who is looking, the step that is running, and what a button does. */
export interface LessonControls {
  readonly viewer: LessonViewer;
  readonly running: { readonly lessonId: string; readonly step: LessonStep } | null;
  readonly onStep: (step: LessonStep, lesson: Lesson) => void;
  readonly onOpen: (kind: LessonDialogKind, lesson: Lesson) => void;
}

/** The server's sentence for a refused step (e.g. the lesson changed meanwhile), else undefined. */
export const refusalOf = (error: unknown): string | undefined =>
  error instanceof ApiError && (error.status === 409 || error.status === 403) ? error.problem?.detail : undefined;
