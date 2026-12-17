import {
  CorrectionReasonRequiredError,
  FieldNotCorrectableError,
  InvalidCorrectionValueError,
  ReturnedBeforeSubmittedError,
  type Correction,
} from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { overridesOf, planCorrection, type CorrectionRequest } from './correction-plan';
import { CorrectionFieldInConflictError, RowNotCorrectableError } from './errors';
import { storedRow } from './rows.fixture';

const REASON = 'The consultant stamp was read from the wrong transmittal.';

function request(overrides: Partial<CorrectionRequest> = {}): CorrectionRequest {
  return {
    id: 'new',
    row: storedRow({ dateSubmitted: '2026-09-01' }),
    inEffect: [],
    field: 'consultantCode',
    value: 'a',
    reason: REASON,
    userId: 'tm-1',
    nowIso: '2026-10-19T08:00:00.000Z',
    ...overrides,
  };
}

function open(overrides: Partial<Correction>): Correction {
  return {
    id: 'old',
    rowKey: 'SD|UNIFIED|T-0001|0',
    field: 'consultantCode',
    excelValue: null,
    correctedValue: 'C',
    reason: REASON,
    correctedBy: 'tm-1',
    correctedAt: '2026-10-01T08:00:00Z',
    status: 'ACTIVE',
    conflictExcelValue: null,
    resolution: null,
    ...overrides,
  };
}

describe('planCorrection', () => {
  it('refuses a date returned before the date submitted, on the dates as corrected', () => {
    const value = '2026-08-20';
    expect(() => planCorrection(request({ field: 'dateReturned', value }))).toThrow(ReturnedBeforeSubmittedError);
    const inEffect = [open({ field: 'dateSubmitted', correctedValue: '2026-08-10' })];
    expect(planCorrection(request({ field: 'dateReturned', value, inEffect })).created.correctedValue).toBe(value);
  });

  it('creates an ACTIVE correction against the Excel value, value coerced, reason trimmed', () => {
    const { created, replaced } = planCorrection(request({ reason: `  ${REASON}  ` }));
    expect(created).toMatchObject({
      id: 'new',
      rowKey: 'SD|UNIFIED|T-0001|0',
      field: 'consultantCode',
      excelValue: null,
      correctedValue: 'A',
      reason: REASON,
      correctedBy: 'tm-1',
      correctedAt: '2026-10-19T08:00:00.000Z',
      status: 'ACTIVE',
    });
    expect(replaced).toEqual([]);
  });

  it('takes over an earlier open correction of the same field, leaving other fields alone', () => {
    const { replaced } = planCorrection(
      request({ inEffect: [open({}), open({ id: 'other', field: 'remarks' })] }),
    );
    expect(replaced.map((c) => [c.id, c.status])).toEqual([['old', 'WITHDRAWN']]);
  });

  it('refuses a field with a conflict to decide', () => {
    expect(() => planCorrection(request({ inEffect: [open({ status: 'CONFLICT' })] }))).toThrow(
      CorrectionFieldInConflictError,
    );
  });

  it('refuses identity and calculated fields, a missing reason and a value that does not fit', () => {
    for (const field of ['submittalRef', 'rev', 'status', 'dueDate'])
      expect(() => planCorrection(request({ field }))).toThrow(FieldNotCorrectableError);
    expect(() => planCorrection(request({ reason: '  ' }))).toThrow(CorrectionReasonRequiredError);
    expect(() => planCorrection(request({ field: 'dateReturned', value: 'yesterday' }))).toThrow(
      InvalidCorrectionValueError,
    );
  });

  it('refuses retired legacy rows and rows removed from the file', () => {
    const retired = storedRow({ source: 'LEGACY', retired: true }, { retiredAt: '2026-10-01T00:00:00Z' });
    const removed = storedRow({}, { removedAt: '2026-10-01T00:00:00Z' });
    expect(() => planCorrection(request({ row: retired }))).toThrow(RowNotCorrectableError);
    expect(() => planCorrection(request({ row: removed }))).toThrow(RowNotCorrectableError);
  });

  it('refuses a Material-only field on a Shop Drawing row', () => {
    expect(() => planCorrection(request({ field: 'manufacturer', value: 'x' }))).toThrow(
      FieldNotCorrectableError,
    );
  });
});

describe('overridesOf', () => {
  it('maps the corrections in effect to coerced values, latest per field winning', () => {
    const overrides = overridesOf([
      open({ id: 'a', correctedValue: 'b', correctedAt: '2026-10-02T00:00:00Z' }),
      open({ id: 'b', correctedValue: 'C', correctedAt: '2026-10-01T00:00:00Z' }),
      open({ id: 'c', field: 'overdueDays', correctedValue: null }),
      open({ id: 'd', field: 'remarks', correctedValue: 'x', status: 'RESOLVED' }),
      open({ id: 'e', field: 'dateReturned', correctedValue: 'not a date', status: 'CONFLICT' }),
      open({ id: 'f', field: 'subcontractor', correctedValue: null }),
    ]);
    expect(overrides).toEqual({ consultantCode: 'B', overdueDays: 0, subcontractor: null });
  });
});
