// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  correctionsHref,
  fileHref,
  filesHref,
  monthEndHref,
  progressHref,
  projectCodeOf,
  projectHref,
  projectSettingsHref,
  registerHref,
  subcontractorHref,
  subcontractorsHref,
  updatesHref,
  uploadHref,
  withProjectHref,
} from './routes';

describe('links to the register', () => {
  it('writes the project and the log (Shop Drawings, the default, left out), the extras and the open submittal', () => {
    expect(registerHref()).toBe('/submittals');
    expect(registerHref({ projectId: 'p1', logType: 'SD', openId: 's1' })).toBe('/submittals?project=p1&open=s1');
    expect(registerHref({ projectId: 'p1', logType: 'MS', more: { status: 'A,B' } })).toBe('/submittals?project=p1&logType=MS&status=A%2CB');
  });
});

describe('links to the other pages', () => {
  it('opens Progress on a project, and on a closed month for its frozen report', () => {
    expect(progressHref('p1')).toBe('/progress?project=p1');
    expect(progressHref('p1', '2026-09')).toBe('/progress?project=p1&month=2026-09');
  });

  it('opens Month-end on a project and month', () => {
    expect(monthEndHref('p1', '2026-09')).toBe('/month-end?project=p1&month=2026-09');
  });

  it('opens Log changes on a log (always written), a project if one is given, and a period', () => {
    expect(updatesHref({ logType: 'SD' })).toBe('/updates?logType=SD');
    expect(updatesHref({ projectId: 'p1', logType: 'AB', period: 'WEEK' })).toBe('/updates?project=p1&logType=AB&period=WEEK');
  });

  it('opens Corrections on a project or on all, and Files on all or one status', () => {
    expect(correctionsHref(null)).toBe('/submittals/corrections');
    expect(correctionsHref('p1')).toBe('/submittals/corrections?project=p1');
    expect(filesHref()).toBe('/import/files');
    expect(filesHref('REFUSED')).toBe('/import/files?status=REFUSED');
    expect(fileHref('f/1')).toBe('/import/files/f%2F1');
  });

  it('carries the log and dates between the subcontractors list and a subcontractor, with a chosen project', () => {
    const view = { logType: 'AB' as const, from: '2026-01-01', to: '2026-06-30' };
    expect(subcontractorsHref({ logType: 'SD' })).toBe('/subcontractors');
    expect(subcontractorsHref(view)).toBe('/subcontractors?logType=AB&from=2026-01-01&to=2026-06-30');
    expect(subcontractorHref('al futtaim', { logType: 'SD' })).toBe('/subcontractors/al%20futtaim');
    expect(subcontractorHref('beta', view, 'p1')).toBe('/subcontractors/beta?project=p1&logType=AB&from=2026-01-01&to=2026-06-30');
  });

  it('opens a project dashboard on its log, its settings, and any page on one project', () => {
    expect(projectHref('i128')).toBe('/projects/i128');
    expect(projectHref('i128', 'MS')).toBe('/projects/i128?logType=MS');
    expect(projectSettingsHref('i128')).toBe('/projects/i128/settings');
    expect(withProjectHref('/import', 'p1')).toBe('/import?project=p1');
    expect(projectCodeOf('/projects/i128')).toBe('i128');
    expect(projectCodeOf('/projects/i128/settings')).toBeNull();
  });
});

describe('link to the upload dialog', () => {
  it('opens the Import hub with the upload parameter the page reads once', () => {
    expect(uploadHref()).toBe('/import?upload=1');
  });
});
