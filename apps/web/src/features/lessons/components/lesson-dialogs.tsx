import type { LessonDialog } from '../lib/controls';
import { focusAfterStep } from '../lib/review';
import { ConfirmLesson } from './confirm-lesson';
import { LessonForm } from './lesson-form';
import { ReturnLesson } from './return-lesson';

interface LessonDialogsProps {
  dialog: LessonDialog | null;
  onClose: () => void;
  onDeleted: () => void;
}

/** The one open dialog of the page. After a step its trigger may be gone, so the page places the focus itself. */
export function LessonDialogs({ dialog, onClose, onDeleted }: LessonDialogsProps) {
  if (dialog === null) return null;
  if (dialog.kind === 'create') return <LessonForm target={dialog} onClose={onClose} onSaved={onClose} />;
  const { kind, lesson } = dialog;
  const done = () => {
    onClose();
    if (kind === 'delete') onDeleted();
    // After the dialog has closed and given the focus back to its trigger.
    setTimeout(() => focusAfterStep(lesson.id));
  };
  if (kind === 'return') return <ReturnLesson lesson={lesson} onClose={onClose} onDone={done} />;
  if (kind === 'delete' || kind === 'withdraw')
    return <ConfirmLesson kind={kind} lesson={lesson} onClose={onClose} onDone={done} />;
  return <LessonForm target={{ kind, lesson }} onClose={onClose} onSaved={done} />;
}
