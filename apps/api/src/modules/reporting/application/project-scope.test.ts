import { describe, expect, it } from 'vitest';
import { inProjectScope } from './project-scope';

const projects = ['p1', 'p2', 'p3'].map((id) => ({ id }));
const ids = (keep: (p: { id: string }) => boolean) => projects.filter(keep).map((p) => p.id);

describe('inProjectScope', () => {
  it('keeps the visible projects, and only the asked ones when some are asked for', () => {
    expect(ids(inProjectScope(['p1', 'p3']))).toEqual(['p1', 'p3']);
    expect(ids(inProjectScope(['p1', 'p3'], []))).toEqual(['p1', 'p3']);
    expect(ids(inProjectScope(['p1', 'p3'], ['p3', 'p2']))).toEqual(['p3']);
  });

  it('builds its sets once, not a scan of the id lists per project', () => {
    const visible = ['p1', 'p2'];
    const keep = inProjectScope(visible);
    visible.push('p3');
    expect(ids(keep)).toEqual(['p1', 'p2']);
  });
});
