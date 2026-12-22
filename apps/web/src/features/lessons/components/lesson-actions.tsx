import { Button } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { lessonActions } from '@innovo/domain';
import type { LessonControls, LessonDialogKind } from '../lib/controls';
import { reviewStateOf } from '../lib/review';
import { lessonsMessages as m } from '../messages';

interface LessonActionsProps {
  lesson: Lesson;
  controls: LessonControls;
}

/** Submit (author), or approve and return (reviewer): the next step of the review. */
function ReviewSteps({ lesson, controls, can }: LessonActionsProps & { can: ReturnType<typeof lessonActions> }) {
  const { running, onStep, onOpen } = controls;
  const onChange = lesson.status === 'APPROVED';
  const busy = running?.lessonId === lesson.id ? running.step : null;
  // One step runs at a time on the page: every other button waits until it has answered.
  const waits = (step: string) => running !== null && busy !== step;
  return (
    <>
      {can.submit && (
        <Button size="sm" loading={busy === 'submit'} disabled={waits('submit')} onClick={() => onStep('submit', lesson)}>
          {m.review.submit}
        </Button>
      )}
      {can.review && (
        <>
          <Button size="sm" icon="check" loading={busy === 'approve'} disabled={waits('approve')} onClick={() => onStep('approve', lesson)}>
            {onChange ? m.review.approveChange : m.review.approve}
          </Button>
          <Button size="sm" variant="secondary" icon="revise" disabled={running !== null} onClick={() => onOpen('return', lesson)}>
            {onChange ? m.review.returnChange : m.review.return}
          </Button>
        </>
      )}
    </>
  );
}

/** The buttons under a lesson: exactly what the shared review rules allow the viewer now; none for a reader. */
export function LessonActions({ lesson, controls }: LessonActionsProps) {
  const { viewer, onOpen, running } = controls;
  if (!viewer.canWrite) return null;
  const waiting = running !== null;
  const can = lessonActions(reviewStateOf(lesson), viewer);
  const open = (kind: LessonDialogKind) => () => onOpen(kind, lesson);
  return (
    <div className="flex flex-wrap gap-2">
      <ReviewSteps {...{ lesson, controls, can }} />
      {can.edit && (
        <Button size="sm" variant="secondary" icon="pencil" disabled={waiting} onClick={open('edit')}>
          {m.edit}
        </Button>
      )}
      {can.proposeChange && (
        <Button size="sm" variant="secondary" icon="pencil" disabled={waiting} onClick={open('propose')}>
          {lesson.changePending ? m.change.revise : m.change.propose}
        </Button>
      )}
      {can.withdrawChange && (
        <Button size="sm" variant="secondary" disabled={waiting} onClick={open('withdraw')}>
          {m.change.withdraw}
        </Button>
      )}
      {can.delete && (
        <Button size="sm" variant="danger" disabled={waiting} onClick={open('delete')}>
          {m.delete}
        </Button>
      )}
    </div>
  );
}
