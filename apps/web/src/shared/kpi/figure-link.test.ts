import { expect, it } from 'vitest';
import { figureHref } from './figure-link';

const filters = { logType: 'SD' as const };

it('opens the register on the project, or on every project, with what the figure counts', () => {
  expect(figureHref('p1', filters, { status: ['A', 'B'] })).toBe('/submittals?project=p1&status=A%2CB');
  expect(figureHref(null, filters, { lateVsPlan: true })).toBe('/submittals?lateVsPlan=true');
});

it('opens the overdue rows of one age; the last age has no end', () => {
  expect(figureHref('p1', filters, { overdueMin: 8, overdueMax: 14 })).toBe('/submittals?project=p1&overdueMin=8&overdueMax=14');
  expect(figureHref('p1', filters, { overdueMin: 31, overdueMax: null })).toBe('/submittals?project=p1&overdueMin=31');
});

it('opens the drawer of one row', () => {
  expect(figureHref('p1', filters, { overdue: true }, 's1')).toBe('/submittals?project=p1&overdue=true&open=s1');
});
