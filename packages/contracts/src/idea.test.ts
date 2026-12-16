import { describe, expect, it } from 'vitest';
import {
  CreateIdeaCommentSchema,
  CreateIdeaSchema,
  IDEA_STATUSES,
  IDEA_STATUS_LABELS,
  SetIdeaStatusSchema,
  UpdateIdeaSchema,
  ideaQueryFromParams,
  ideaQueryToParams,
} from './idea';
import { ROLE_PERMISSIONS } from './reference';

describe('ideas board contracts (ADR-0021)', () => {
  it('has a fixed status list with a label each', () => {
    expect(IDEA_STATUSES).toEqual(['NEW', 'UNDER_REVIEW', 'ACCEPTED', 'DONE', 'REJECTED']);
    expect(Object.values(IDEA_STATUS_LABELS)).toEqual(['New', 'Under review', 'Accepted', 'Done', 'Rejected']);
  });

  it('needs a title and a description; the category is optional and blank is not a category', () => {
    expect(CreateIdeaSchema.safeParse({ title: 'Idea', description: 'Why' }).success).toBe(true);
    expect(CreateIdeaSchema.safeParse({ title: 'Idea', description: 'Why', category: null }).success).toBe(true);
    expect(CreateIdeaSchema.safeParse({ title: ' ', description: 'Why' }).success).toBe(false);
    expect(CreateIdeaSchema.safeParse({ title: 'Idea', description: 'Why', category: '  ' }).success).toBe(false);
    expect(CreateIdeaSchema.safeParse({ title: 'Idea', description: 'Why', status: 'DONE' }).success).toBe(false);
    expect(UpdateIdeaSchema.safeParse({}).success).toBe(false);
    expect(UpdateIdeaSchema.safeParse({ title: 'New title' }).success).toBe(true);
  });

  it('takes a status with an optional note, and a non-empty comment', () => {
    expect(SetIdeaStatusSchema.safeParse({ status: 'ACCEPTED', note: 'Next quarter' }).success).toBe(true);
    expect(SetIdeaStatusSchema.safeParse({ status: 'Accepted' }).success).toBe(false);
    expect(CreateIdeaCommentSchema.safeParse({ text: '  ' }).success).toBe(false);
    expect(CreateIdeaCommentSchema.parse({ text: ' Good one ' })).toEqual({ text: 'Good one' });
  });

  it('round-trips the list query through the URL', () => {
    const query = { q: 'crane', status: ['NEW', 'ACCEPTED'] as const, sort: { field: 'votes', direction: 'desc' } as const, page: 2 };
    const params = ideaQueryToParams({ ...query, status: [...query.status] });
    expect(params.toString()).toBe('q=crane&status=NEW%2CACCEPTED&sort=-votes&page=2');
    const back = ideaQueryFromParams(params);
    expect(back.success && back.data).toEqual({ ...query, status: ['NEW', 'ACCEPTED'] });
    expect(ideaQueryFromParams(new URLSearchParams('sort=-title')).success).toBe(false);
  });

  it('lets everyone except viewers write, and only admins review', () => {
    const roles = Object.entries(ROLE_PERMISSIONS);
    expect(roles.filter(([, p]) => p.includes('ideas:write')).map(([r]) => r)).toEqual(['ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER']);
    expect(roles.filter(([, p]) => p.includes('ideas:review')).map(([r]) => r)).toEqual(['ADMIN']);
  });
});
