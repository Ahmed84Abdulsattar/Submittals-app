import type { ProjectSummary } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { linkedPageOf, resolveLink } from './project-link';

const project = (id: string, code: string) => ({ id, code, name: `Project ${code}` }) as ProjectSummary;
const harbour = project('p1', 'i120');
const marina = project('p2', 'i128');
const PROJECTS = [harbour, marina];

function resolve(query: string) {
  const link = resolveLink(new URLSearchParams(query), PROJECTS);
  return link && { query: link.params.toString(), missing: link.missing, shown: link.shown.map((p) => p.id) };
}

describe('project links', () => {
  it('leaves a link to a known project, or to none, as it is', () => {
    expect(resolve('project=p1&logType=MS')).toBeNull();
    expect(resolve('')).toBeNull();
    expect(resolve('project=p1,p2')).toBeNull();
    expect(linkedPageOf('/issues')).toBeNull();
    expect(linkedPageOf('/progress')).toEqual({ without: 'one' });
  });

  it('turns a project code into the id, whatever the case, and keeps the rest of the link', () => {
    expect(resolve('project=I128&month=2026-10')).toEqual({ query: 'month=2026-10&project=p2', missing: false, shown: ['p2'] });
  });

  it('writes an old link\'s `projectIds` as `project`', () => {
    expect(resolve('projectIds=i120&logType=MS')).toEqual({ query: 'logType=MS&project=p1', missing: false, shown: ['p1'] });
    expect(resolve('projectIds=p1')).toEqual({ query: 'project=p1', missing: false, shown: ['p1'] });
  });

  it('never opens another project instead: the project and the month of the link go', () => {
    expect(resolve('project=secret&month=2026-09&logType=MS')).toEqual({ query: 'logType=MS', missing: true, shown: [] });
    expect(resolve('project=secret&status=C')).toEqual({ query: 'status=C', missing: true, shown: [] });
    expect(resolve('projectIds=secret&projectIds=p1')).toEqual({ query: 'project=p1', missing: true, shown: ['p1'] });
  });
});
