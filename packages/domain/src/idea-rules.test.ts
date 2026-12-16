import { describe, expect, it } from 'vitest';
import {
  IDEA_WORKFLOW,
  INITIAL_IDEA_STATUS,
  IdeaLockedError,
  IdeaNotYoursError,
  assertCanDeleteIdeaComment,
  assertIdeaAction,
  canDeleteIdeaComment,
  canDoIdeaAction,
  ideaStatusNote,
  type IdeaActor,
  type IdeaState,
  type IdeaWorkflowStatus,
} from './idea-rules';

const author: IdeaActor = { id: 'author', canWrite: true, canReview: false };
const other: IdeaActor = { id: 'other', canWrite: true, canReview: false };
const admin: IdeaActor = { id: 'admin', canWrite: true, canReview: true };
/** Posted ideas earlier, has been made a viewer since. */
const formerAuthor: IdeaActor = { id: 'author', canWrite: false, canReview: false };
const idea = (status: IdeaWorkflowStatus): IdeaState => ({ status, authorId: 'author' });
const handled = IDEA_WORKFLOW.filter((s) => s !== INITIAL_IDEA_STATUS);

describe('idea rules (ADR-0021)', () => {
  it('starts every idea as NEW', () => {
    expect(INITIAL_IDEA_STATUS).toBe('NEW');
  });

  it('lets only the author edit, and only while the idea is NEW', () => {
    expect(canDoIdeaAction('edit', idea('NEW'), author)).toBe(true);
    for (const actor of [other, admin, formerAuthor])
      expect(() => assertIdeaAction('edit', idea('NEW'), actor)).toThrow(IdeaNotYoursError);
    for (const status of handled) expect(() => assertIdeaAction('edit', idea(status), author)).toThrow(IdeaLockedError);
  });

  it('lets an admin edit their own new idea, like any author', () => {
    expect(canDoIdeaAction('edit', { status: 'NEW', authorId: 'admin' }, admin)).toBe(true);
    expect(canDoIdeaAction('edit', { status: 'ACCEPTED', authorId: 'admin' }, admin)).toBe(false);
  });

  it('lets the author delete a NEW idea and an admin any idea', () => {
    expect(canDoIdeaAction('delete', idea('NEW'), author)).toBe(true);
    for (const status of IDEA_WORKFLOW) expect(canDoIdeaAction('delete', idea(status), admin)).toBe(true);
    for (const status of handled) expect(() => assertIdeaAction('delete', idea(status), author)).toThrow(IdeaLockedError);
    for (const actor of [other, formerAuthor])
      expect(() => assertIdeaAction('delete', idea('NEW'), actor)).toThrow(IdeaNotYoursError);
  });

  it('lets only an admin set the status, from any status', () => {
    for (const status of IDEA_WORKFLOW) {
      expect(() => assertIdeaAction('review', idea(status), admin)).not.toThrow();
      expect(() => assertIdeaAction('review', idea(status), author)).toThrow(IdeaNotYoursError);
    }
  });

  it('lets a comment be deleted by its author or an admin', () => {
    expect(canDeleteIdeaComment('author', author)).toBe(true);
    expect(canDeleteIdeaComment('author', admin)).toBe(true);
    expect(canDeleteIdeaComment('author', formerAuthor)).toBe(false);
    expect(() => assertCanDeleteIdeaComment('author', other)).toThrow(IdeaNotYoursError);
    expect(() => assertCanDeleteIdeaComment('author', author)).not.toThrow();
  });

  it('keeps the note trimmed, and none when it is missing or blank', () => {
    expect(ideaStatusNote('  Next quarter ')).toBe('Next quarter');
    for (const blank of [undefined, null, '', '   ']) expect(ideaStatusNote(blank)).toBeNull();
  });
});
