import type { IdeaActor } from '@innovo/domain';
import type { RequestAuth } from '../../../common';

/** The signed-in user as the idea rules see them. */
export const ideaActorOf = (auth: RequestAuth): IdeaActor => ({
  id: auth.user.id,
  canWrite: auth.permissions.includes('ideas:write'),
  canReview: auth.permissions.includes('ideas:review'),
});
