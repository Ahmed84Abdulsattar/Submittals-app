import type { Correction } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { readModelOf, sameReadModel, viewRows } from './row-views';
import { storedRow, testSettings, TODAY } from './rows.fixture';

const SETTINGS = testSettings();

function correction(overrides: Partial<Correction>): Correction {
  return {
    id: 'c1',
    rowKey: 'SD|UNIFIED|T-0001|0',
    field: 'consultantCode',
    excelValue: null,
    correctedValue: 'A',
    reason: 'Consultant letter not typed in the log',
    correctedBy: 'tm',
    correctedAt: '2026-10-01T08:00:00Z',
    status: 'ACTIVE',
    conflictExcelValue: null,
    resolution: null,
    ...overrides,
  };
}

describe('viewRows', () => {
  it('marks the lower revision superseded and keeps the order of the input', () => {
    const rows = [
      storedRow({ rev: 1, dateSubmitted: '2026-09-01' }),
      storedRow({ rev: 0, dateSubmitted: '2026-08-01', consultantCode: 'C' }),
    ];
    const views = viewRows(rows, [], SETTINGS, TODAY);
    expect(views.map((v) => [v.effective.row.rev, v.ev.revisionState])).toEqual([
      [1, 'L'],
      [0, 'S'],
    ]);
  });

  it('evaluates removed and retired revisions apart, so they never supersede a live row', () => {
    const live = storedRow({ rev: 0, submittalRef: 'T-9' });
    const removed = storedRow({ rev: 3, submittalRef: 'T-9' }, { removedAt: '2026-10-10T00:00:00Z' });
    const views = viewRows([live, removed], [], SETTINGS, TODAY);
    expect(views.map((v) => v.ev.revisionState)).toEqual(['L', 'L']);
  });

  it('applies corrections in effect before the rules and lists them on the view', () => {
    const rows = [storedRow({ dateSubmitted: '2026-09-01' })];
    const [view] = viewRows(rows, [correction({})], SETTINGS, TODAY);
    expect(view?.effective.row.consultantCode).toBe('A');
    expect(view?.ev.status).toBe('A');
    expect(view?.inEffect.map((c) => c.id)).toEqual(['c1']);
    const [plain] = viewRows(rows, [correction({ status: 'WITHDRAWN' })], SETTINGS, TODAY);
    expect(plain?.ev.status).toBe('UR');
    expect(plain?.inEffect).toEqual([]);
  });
});

describe('readModelOf', () => {
  it('takes revision state, status, discipline and group from the evaluated row', () => {
    const rows = [storedRow({ category: '1.04 Concrete Works', dateSubmitted: '2026-09-01' })];
    const [view] = viewRows(rows, [], SETTINGS, TODAY);
    const model = view === undefined ? undefined : readModelOf(view);
    expect(model).toEqual({
      revisionState: 'L',
      status: 'UR',
      discipline: 'STU', // the category's default STR is a variant of STU (D48)
      groupName: '1. Structure',
    });
    expect(model && sameReadModel(model, { ...model })).toBe(true);
    expect(model && sameReadModel(model, { ...model, status: 'A' })).toBe(false);
  });
});
