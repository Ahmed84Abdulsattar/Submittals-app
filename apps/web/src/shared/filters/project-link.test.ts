import type { ProjectSummary } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { linkedPageOf, resolveLink, type LinkedPage } from './project-link';

const project = (id: string, code: string) => ({ id, code, name: `Project ${code}` }) as ProjectSummary;
const harbour = project('p1', 'i120');
const marina = project('p2', 'i128');
const PROJECTS = [harbour, marina];

function resolve(pathname: string, query: string) {
  const link = resolveLink(linkedPageOf(pathname) as LinkedPage, new URLSearchParams(query), PROJECTS, marina);
  return link && { query: link.params.toString(), missing: link.missing, shown: link.shown.map((p) => p.id) };
}

describe('project links', () => {
  it('leaves a link to a known project, or to none, as it is', () => {
    expect(resolve('/progress', 'project=p1&logType=MS')).toBeNull();
    expect(resolve('/progress', '')).toBeNull();
    expect(resolve('/', 'projectIds=p1,p2')).toBeNull();
    expect(linkedPageOf('/issues')).toBeNull();
  });

  it('turns a project code into the id, whatever the case, and keeps the rest of the link', () => {
    expect(resolve('/progress', 'project=I128&month=2026-10')).toEqual({ query: 'month=2026-10&project=p2', missing: false, shown: ['p2'] });
    expect(resolve('/look-ahead', 'projectIds=i120&logType=MS')).toEqual({ query: 'logType=MS&projectIds=p1', missing: false, shown: ['p1'] });
  });

  it('opens a one-project page on the fallback, without the month of the other project', () => {
    expect(resolve('/progress', 'project=secret&month=2026-09&logType=MS')).toEqual({ query: 'logType=MS&project=p2', missing: true, shown: ['p2'] });
  });

  it('shows every project, or the ones left, where a page can', () => {
    expect(resolve('/submittals', 'project=secret&status=C')).toEqual({ query: 'status=C', missing: true, shown: [] });
    expect(resolve('/subcontractors/abc', 'project=secret')).toEqual({ query: '', missing: true, shown: [] });
    expect(resolve('/', 'projectIds=secret&projectIds=p1')).toEqual({ query: 'projectIds=p1', missing: true, shown: ['p1'] });
    expect(resolve('/month-end', 'project=secret&month=2026-09')).toEqual({ query: '', missing: true, shown: [] });
  });
});
