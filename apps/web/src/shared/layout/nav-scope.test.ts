// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NO_SCOPE, dashboardCodeOf, parseStoredScope, scopeOfPage, scopedHref, type NavScope } from './nav-scope';

const q = (query: string) => new URLSearchParams(query);
const marinaMaterials: NavScope = { projectId: 'p-125', logType: 'MS' };

describe('scope of the page in view', () => {
  it('reads the project and the log of a report page', () => {
    expect(scopeOfPage('/', q('projectIds=p-128&logType=AB'), NO_SCOPE)).toEqual({ projectId: 'p-128', logType: 'AB' });
    expect(scopeOfPage('/submittals', q('project=p-125&logType=MS&status=C'), NO_SCOPE)).toEqual(marinaMaterials);
  });

  it('takes All projects as a choice on the pages that can show every project', () => {
    expect(scopeOfPage('/', q(''), marinaMaterials)).toEqual({ projectId: null, logType: 'SD' });
    expect(scopeOfPage('/submittals', q('logType=MS'), marinaMaterials)).toEqual({ projectId: null, logType: 'MS' });
  });

  it('keeps the remembered project on a one-project page opened without one', () => {
    expect(scopeOfPage('/progress', q(''), marinaMaterials)).toEqual({ projectId: 'p-125', logType: 'SD' });
    expect(scopeOfPage('/packages', q('project=p-128'), marinaMaterials)).toEqual({ projectId: 'p-128', logType: 'SD' });
  });

  it('keeps everything on a page without a scope', () => {
    expect(scopeOfPage('/issues', q(''), marinaMaterials)).toBe(marinaMaterials);
    expect(scopeOfPage('/import/files', q('project=x'), marinaMaterials)).toBe(marinaMaterials);
    expect(scopeOfPage('/projects/i125/settings', q(''), marinaMaterials)).toBe(marinaMaterials);
  });

  it('reads a project dashboard by its code once the project list knows it', () => {
    const idOfCode = (code: string) => (code === 'i128' ? 'p-128' : undefined);
    expect(scopeOfPage('/projects/i128', q('logType=AB'), marinaMaterials, idOfCode)).toEqual({ projectId: 'p-128', logType: 'AB' });
    expect(scopeOfPage('/projects/i999', q(''), marinaMaterials, idOfCode)).toEqual({ projectId: 'p-125', logType: 'SD' });
    expect(dashboardCodeOf('/projects/i128/settings')).toBeNull();
  });
});

describe('links that keep the scope', () => {
  it('opens each page on the project in view, with the parameter that page reads', () => {
    expect(scopedHref('/submittals', marinaMaterials)).toBe('/submittals?project=p-125&logType=MS');
    expect(scopedHref('/look-ahead', marinaMaterials)).toBe('/look-ahead?projectIds=p-125&logType=MS');
    expect(scopedHref('/', { projectId: 'p-125', logType: 'SD' })).toBe('/?projectIds=p-125');
  });

  it('leaves the default log and All projects out, and pages without a scope alone', () => {
    expect(scopedHref('/submittals', NO_SCOPE)).toBe('/submittals');
    expect(scopedHref('/progress', { projectId: null, logType: 'SD' })).toBe('/progress');
    expect(scopedHref('/issues', marinaMaterials)).toBe('/issues');
    expect(scopedHref('/import', marinaMaterials)).toBe('/import');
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
