// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  NO_SCOPE,
  isScopedPage,
  parseStoredScope,
  scopeChangeHref,
  scopeOfPage,
  scopedHref,
  type NavScope,
} from './nav-scope';

const q = (query: string) => new URLSearchParams(query);
const PROJECTS = [
  { id: 'p-125', code: 'i125' },
  { id: 'p-128', code: 'i128' },
];
const marinaMaterials: NavScope = { projectId: 'p-125', projectCode: 'i125', logType: 'MS' };

describe('scope of the page in view', () => {
  it('reads the project and the log of a report page, with the code from the project list', () => {
    expect(scopeOfPage('/subcontractors', q('project=p-128&logType=AB'), NO_SCOPE, PROJECTS)).toEqual({
      projectId: 'p-128',
      projectCode: 'i128',
      logType: 'AB',
    });
    expect(scopeOfPage('/submittals', q('project=p-125&logType=MS&status=C'), NO_SCOPE, PROJECTS)).toEqual(marinaMaterials);
  });

  it('still reads the project of an old link (`projectIds`)', () => {
    expect(scopeOfPage('/look-ahead', q('projectIds=p-128'), NO_SCOPE, PROJECTS).projectId).toBe('p-128');
  });

  it('takes All projects as a choice on every scoped page, the one-project pages included', () => {
    expect(scopeOfPage('/', q('project=p-128'), marinaMaterials, PROJECTS)).toEqual({ projectId: null, projectCode: null, logType: 'SD' });
    expect(scopeOfPage('/submittals', q('logType=MS'), marinaMaterials)).toEqual({ projectId: null, projectCode: null, logType: 'MS' });
    expect(scopeOfPage('/progress', q(''), marinaMaterials)).toEqual({ projectId: null, projectCode: null, logType: 'SD' });
  });

  it('keeps everything on a page without a scope', () => {
    expect(scopeOfPage('/issues', q(''), marinaMaterials)).toBe(marinaMaterials);
    expect(scopeOfPage('/import/files', q('project=x'), marinaMaterials)).toBe(marinaMaterials);
    expect(scopeOfPage('/projects/i125/settings', q(''), marinaMaterials)).toBe(marinaMaterials);
  });

  it('reads a project dashboard by its code once the project list knows it', () => {
    expect(scopeOfPage('/projects/I128', q('logType=AB'), marinaMaterials, PROJECTS)).toEqual({ projectId: 'p-128', projectCode: 'i128', logType: 'AB' });
    expect(scopeOfPage('/projects/i999', q(''), marinaMaterials, PROJECTS)).toEqual({ ...marinaMaterials, logType: 'SD' });
  });

  it('shows the scope bar on the dashboards and the report pages only', () => {
    for (const path of ['/', '/projects/i128', '/submittals', '/look-ahead', '/packages', '/subcontractors', '/progress', '/updates']) {
      expect(isScopedPage(path)).toBe(true);
    }
    for (const path of ['/issues', '/import', '/projects', '/projects/i128/settings', '/submittals/corrections', '/subcontractors/x']) {
      expect(isScopedPage(path)).toBe(false);
    }
  });
});

describe('links that keep the scope', () => {
  it('opens each page on the project in view, always with `project`', () => {
    expect(scopedHref('/submittals', marinaMaterials)).toBe('/submittals?project=p-125&logType=MS');
    expect(scopedHref('/look-ahead', marinaMaterials)).toBe('/look-ahead?project=p-125&logType=MS');
  });

  it('opens the Dashboard of one project as the dashboard of that project, never `/?project=`', () => {
    expect(scopedHref('/', marinaMaterials)).toBe('/projects/i125?logType=MS');
    expect(scopedHref('/', { projectId: 'p-125', projectCode: null, logType: 'SD' })).toBe('/');
    expect(scopedHref('/', NO_SCOPE)).toBe('/');
  });

  it('leaves the default log and All projects out, and pages without a scope alone', () => {
    expect(scopedHref('/submittals', NO_SCOPE)).toBe('/submittals');
    expect(scopedHref('/progress', { projectId: null, projectCode: null, logType: 'SD' })).toBe('/progress');
    expect(scopedHref('/issues', marinaMaterials)).toBe('/issues');
    expect(scopedHref('/import', marinaMaterials)).toBe('/import');
  });
});

describe('a choice in the scope bar', () => {
  it('picks the dashboard: one project opens its own, All projects opens `/`, the log stays', () => {
    expect(scopeChangeHref('/', 'logType=MS', { projectId: 'p-128' }, PROJECTS)).toBe('/projects/i128?logType=MS');
    expect(scopeChangeHref('/projects/i128', 'logType=AB&discipline=ARC', { projectId: '' }, PROJECTS)).toBe('/?logType=AB');
    expect(scopeChangeHref('/projects/i128', '', { projectId: 'p-125' }, PROJECTS)).toBe('/projects/i125');
  });

  it('changes the log of a dashboard in place and keeps its filters', () => {
    expect(scopeChangeHref('/projects/i128', 'discipline=ARC&location2=A', { logType: 'MS' }, PROJECTS)).toBe('/projects/i128?discipline=ARC&logType=MS');
    expect(scopeChangeHref('/', 'logType=MS', { logType: 'SD' }, PROJECTS)).toBe('/');
  });

  it('writes the project of a report page as `project`, and drops what belonged to the previous one', () => {
    expect(scopeChangeHref('/submittals', 'projectIds=p-1&status=C&page=3&open=s1', { projectId: 'p-128' }, PROJECTS)).toBe(
      '/submittals?status=C&project=p-128',
    );
    expect(scopeChangeHref('/progress', 'project=p-125&month=2026-09&logType=MS', { projectId: '' }, PROJECTS)).toBe('/progress?logType=MS');
    expect(scopeChangeHref('/updates', 'project=p-125&kind=added&q=door&page=2&period=MONTH', { logType: 'AB' }, PROJECTS)).toBe(
      '/updates?project=p-125&period=MONTH&logType=AB',
    );
  });

  it('keeps the page state when the app moves to the log the project has, not when the person picks a log', () => {
    // Month-end opens a closed month of a Materials-only project: the log is corrected, the month stays.
    const search = 'project=p-125&month=2026-09&compare=2026-08&version=2';
    expect(scopeChangeHref('/progress', search, { logType: 'MS' }, PROJECTS, { keepPageState: true })).toBe(
      '/progress?project=p-125&month=2026-09&compare=2026-08&version=2&logType=MS',
    );
    expect(scopeChangeHref('/submittals', 'project=p-125&page=3&open=s1', { logType: 'MS' }, PROJECTS, { keepPageState: true })).toBe(
      '/submittals?project=p-125&page=3&open=s1&logType=MS',
    );
    expect(scopeChangeHref('/progress', search, { logType: 'MS' }, PROJECTS)).toBe('/progress?project=p-125&logType=MS');
  });
});

describe('remembered scope', () => {
  it('reads what was written and ignores anything else', () => {
    expect(parseStoredScope(JSON.stringify(marinaMaterials))).toEqual(marinaMaterials);
    expect(parseStoredScope(null)).toEqual(NO_SCOPE);
    expect(parseStoredScope('not json')).toEqual(NO_SCOPE);
    expect(parseStoredScope('{"projectId":7,"logType":"XX"}')).toEqual(NO_SCOPE);
  });
});
