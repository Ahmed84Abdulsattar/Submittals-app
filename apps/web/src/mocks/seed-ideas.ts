import type { IdeaStatus } from '@innovo/contracts';
import type { HandlerContext } from './context';
import type { StoredIdea, StoredIdeaComment } from './stored-idea';
import { loadUser } from './users';

interface DemoIdea {
  readonly title: string;
  readonly description: string;
  readonly category: string | null;
  readonly status: IdeaStatus;
  readonly statusNote: string | null;
  readonly author: string;
  readonly voters: readonly string[];
  readonly createdAt: string;
  readonly comments: readonly { readonly by: string; readonly text: string; readonly at: string }[];
}

/** Demo ideas (ADR-0021): one new, one under review and one accepted with a note, by different demo users. */
export const DEMO_IDEAS: readonly DemoIdea[] = [
  {
    title: 'One shared sample room for all towers',
    description:
      'Approved material samples are kept on each site, so the same sample is sent to the consultant again for the next project. One labelled sample room would let teams reuse an approved sample.',
    category: 'Materials',
    status: 'UNDER_REVIEW',
    statusNote: 'The stores team is checking the space at the main yard.',
    author: 'u-eng',
    voters: ['u-admin', 'u-tm', 'u-eng'],
    createdAt: '2026-09-28T07:40:00.000Z',
    comments: [
      { by: 'u-tm', text: 'This would also save the courier trips to the consultant.', at: '2026-09-29T06:15:00.000Z' },
      { by: 'u-eng', text: 'I can list the samples we have on site this week.', at: '2026-09-29T09:30:00.000Z' },
    ],
  },
  {
    title: 'Weekly 15-minute call with each subcontractor on late drawings',
    description: 'A short fixed call on the overdue list, before the consultant meeting, so the dates in the log are agreed once a week.',
    category: 'Coordination',
    status: 'ACCEPTED',
    statusNote: 'Starts with the facade subcontractors next month.',
    author: 'u-tm',
    voters: ['u-eng'],
    createdAt: '2026-09-10T11:05:00.000Z',
    comments: [{ by: 'u-admin', text: 'Please share the agenda with the other projects.', at: '2026-09-14T08:00:00.000Z' }],
  },
  {
    title: 'Checklist on the first page of every shop drawing set',
    description: 'A one-page checklist (reference, revision, location, coordinated trades) would catch the mistakes that come back as Code C.',
    category: null,
    status: 'NEW',
    statusNote: null,
    author: 'u-eng',
    voters: [],
    createdAt: '2026-10-12T05:50:00.000Z',
    comments: [],
  },
];

/** Stores the demo ideas with their comments and votes. */
export async function seedIdeas(ctx: HandlerContext): Promise<void> {
  const ref = async (userId: string) => {
    const user = await loadUser(ctx.db, userId);
    return { id: user.id, name: user.name };
  };
  const ideas: StoredIdea[] = [];
  const comments: StoredIdeaComment[] = [];
  for (const { comments: said, voters, author, ...idea } of DEMO_IDEAS) {
    const id = ctx.newId();
    ideas.push({ ...idea, id, author: await ref(author), voterIds: [...voters], updatedAt: idea.createdAt });
    for (const { by, text, at } of said)
      comments.push({ id: ctx.newId(), ideaId: id, text, author: await ref(by), createdAt: at });
  }
  await ctx.db.saveIdeas(ideas);
  await ctx.db.saveIdeaComments(comments);
}
