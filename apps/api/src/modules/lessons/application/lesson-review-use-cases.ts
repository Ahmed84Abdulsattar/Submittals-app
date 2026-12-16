import type { Lesson, ProposeLessonChange, ReviewLesson } from '@innovo/contracts';
import { reviewLesson, type LessonActor } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { reviewStateOf, textOf } from './lesson-view';
import { LessonWriter, type LessonPlan } from './lesson-writer';
import type { StoredLesson } from './ports';

/** POST /lessons/{lessonId}/submit: the author sends a draft or a returned lesson to the reviewers (ADR-0022). */
@Injectable()
export class SubmitLesson {
  constructor(
    @Inject(LessonWriter) private readonly writer: LessonWriter,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(lessonId: string, actor: LessonActor): Promise<Lesson> {
    return this.writer.run({ lessonId, actor, action: 'submit' }, (lesson) => ({
      write: { status: 'IN_REVIEW', reviewNote: null, submittedAt: this.clock.now().toISOString() },
      audit: { action: 'lesson.submitted', before: { status: lesson.status }, after: { status: 'IN_REVIEW' } },
    }));
  }
}

interface Decision {
  readonly by: string;
  readonly at: string;
  readonly note: string;
}

function decideLesson(lesson: StoredLesson, status: 'APPROVED' | 'CHANGES_REQUESTED', by: Decision): LessonPlan {
  const reviewed = { status, reviewedById: by.by, reviewedAt: by.at };
  const before = { status: lesson.status };
  if (status === 'APPROVED')
    return { write: { ...reviewed, reviewNote: null }, audit: { action: 'lesson.approved', before, after: { status } } };
  return {
    write: { ...reviewed, reviewNote: by.note },
    audit: { action: 'lesson.returned', before, after: { status, note: by.note } },
  };
}

/** Approve: the proposed text replaces the approved one. Return: the approved text stays, the proposal gets the note. */
function decideChange(lesson: StoredLesson, result: 'applied' | 'CHANGES_REQUESTED', by: Decision): LessonPlan {
  const { change } = lesson;
  if (change === null) throw new TypeError('a review of a change needs the change'); // reviewLesson refuses this before
  const proposed = textOf(change);
  if (result === 'applied')
    return {
      write: { ...proposed, change: null, reviewedById: by.by, reviewedAt: by.at },
      audit: { action: 'lesson.change_approved', before: textOf(lesson), after: proposed },
    };
  const kept = { ...proposed, proposedById: change.proposedBy.id, proposedAt: change.proposedAt };
  return {
    write: { change: { ...kept, status: result, reviewNote: by.note } },
    audit: { action: 'lesson.change_returned', before: { status: change.status }, after: { status: result, note: by.note } },
  };
}

/** POST /lessons/{lessonId}/review (`lessons:approve`): decides what waits, the lesson or its proposed change. */
@Injectable()
export class DecideLesson {
  constructor(
    @Inject(LessonWriter) private readonly writer: LessonWriter,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(lessonId: string, input: ReviewLesson, actor: LessonActor): Promise<Lesson> {
    const { decision, note, expectedUpdatedAt } = input;
    return this.writer.run({ lessonId, actor, action: 'review', expectedUpdatedAt }, (lesson) => {
      const outcome = reviewLesson(reviewStateOf(lesson), actor, decision, note);
      const by: Decision = { by: actor.id, at: this.clock.now().toISOString(), note: note ?? '' };
      return outcome.target === 'lesson'
        ? decideLesson(lesson, outcome.status, by)
        : decideChange(lesson, outcome.result, by);
    });
  }
}

/** PUT /lessons/{lessonId}/change: a new proposal, or the proposer's revision of it; waits for review (again). */
@Injectable()
export class ProposeChange {
  constructor(
    @Inject(LessonWriter) private readonly writer: LessonWriter,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(lessonId: string, text: ProposeLessonChange, actor: LessonActor): Promise<Lesson> {
    const proposedAt = this.clock.now().toISOString();
    return this.writer.run({ lessonId, actor, action: 'proposeChange' }, (lesson) => ({
      write: { change: { ...text, status: 'IN_REVIEW', proposedById: actor.id, proposedAt, reviewNote: null } },
      audit: { action: 'lesson.change_proposed', before: textOf(lesson), after: textOf(text) },
    }));
  }
}

/** DELETE /lessons/{lessonId}/change: the proposer or a reviewer drops the proposal; the approved text stays. */
@Injectable()
export class WithdrawChange {
  constructor(@Inject(LessonWriter) private readonly writer: LessonWriter) {}

  execute(lessonId: string, actor: LessonActor): Promise<Lesson> {
    return this.writer.run({ lessonId, actor, action: 'withdrawChange' }, (lesson) => ({
      write: { change: null },
      audit: {
        action: 'lesson.change_withdrawn',
        before: lesson.change === null ? null : textOf(lesson.change),
        after: null,
      },
    }));
  }
}
