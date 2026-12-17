import { describe, expect, it } from 'vitest';
import { row } from '../__tests__/builders';
import {
  CorrectionReasonRequiredError,
  CorrectionStateError,
  FieldNotCorrectableError,
  InvalidCorrectionValueError,
  ReturnedBeforeSubmittedError,
} from '../errors';
import { applyCorrections } from './apply';
import { assertDatesInOrder } from './date-order';
import { acceptExcel, keepCorrection, reconcileCorrections, withdrawCorrection } from './reconcile';
import type { Correction } from './types';
import { validateCorrection } from './values';

const KEY = 'SD|UNIFIED|T-0001|0';

function correction(overrides: Partial<Correction>): Correction {
  return {
    id: 'c1',
    rowKey: KEY,
    field: 'consultantCode',
    excelValue: null,
    correctedValue: 'B',
    reason: 'Consultant letter CL-12 not typed in the log',
    correctedBy: 'tm',
    correctedAt: '2026-10-01T08:00:00Z',
    status: 'ACTIVE',
    conflictExcelValue: null,
    resolution: null,
    ...overrides,
  };
}

describe('applyCorrections', () => {
  const excel = row({ dateSubmitted: '2026-09-01' });

  it('applies corrections in effect (ACTIVE, CONFLICT) and lists Excel vs corrected values', () => {
    const result = applyCorrections(excel, KEY, [
      correction({}),
      correction({
        id: 'c2',
        field: 'dateReturned',
        correctedValue: '2026-09-20',
        status: 'CONFLICT',
      }),
      correction({ id: 'c3', field: 'remarks', correctedValue: 'x', status: 'RESOLVED' }),
      correction({ id: 'c4', rowKey: 'other', field: 'remarks', correctedValue: 'y' }),
    ]);
    expect(result.row.consultantCode).toBe('B');
    expect(result.row.dateReturned).toBe('2026-09-20');
    expect(result.row.remarks).toBeNull();
    expect(
      result.corrected.map((c) => [c.field, c.excelValue, c.correctedValue, c.inConflict]),
    ).toEqual([
      ['consultantCode', null, 'B', false],
      ['dateReturned', null, '2026-09-20', true],
    ]);
  });

  it('ignores fields that the log type cannot correct', () => {
    const result = applyCorrections(excel, KEY, [
      correction({ field: 'manufacturer', correctedValue: 'M' }),
    ]);
    expect(result.corrected).toEqual([]);
  });

  it('an Overdue Days correction on a legacy row replaces the calculation', () => {
    const legacy = row({ source: 'LEGACY', overdueSource: 'CALCULATED' });
    const result = applyCorrections(legacy, KEY, [
      correction({ field: 'overdueDays', correctedValue: 5 }),
    ]);
    expect(result.row).toMatchObject({ overdueDays: 5, overdueSource: 'EXCEL' });
  });
});

describe('reconcileCorrections', () => {
  const c = correction({});

  it('resolves automatically when the Excel now holds the corrected value', () => {
    const r = reconcileCorrections([c], row({ consultantCode: 'B' }));
    expect(r.corrections[0]).toMatchObject({ status: 'RESOLVED', resolution: 'AUTO_MATCHED' });
    expect(r.transitions).toEqual([
      {
        correctionId: 'c1',
        from: 'ACTIVE',
        to: 'RESOLVED',
        resolution: 'AUTO_MATCHED',
        excelValue: 'B',
      },
    ]);
  });

  it('stays active while the Excel is unchanged, and when the row left the file', () => {
    expect(reconcileCorrections([c], row()).transitions).toEqual([]);
    expect(reconcileCorrections([c], null).corrections[0]).toBe(c);
  });

  it('goes to CONFLICT (still in effect) when the Excel changed the field to another value', () => {
    const r = reconcileCorrections([c], row({ consultantCode: 'C' }));
    expect(r.corrections[0]).toMatchObject({ status: 'CONFLICT', conflictExcelValue: 'C' });
    const again = reconcileCorrections(r.corrections, row({ consultantCode: 'C' }));
    expect(again.transitions).toEqual([]);
  });

  it('never conflicts on Overdue Days; resolves once the row has a Date Returned (C1)', () => {
    const overdue = correction({ field: 'overdueDays', excelValue: 12, correctedValue: 0 });
    expect(reconcileCorrections([overdue], row({ overdueDays: 13 })).transitions).toEqual([]);
    const returned = reconcileCorrections([overdue], row({ dateReturned: '2026-10-02' }));
    expect(returned.corrections[0]).toMatchObject({
      status: 'RESOLVED',
      resolution: 'AUTO_MATCHED',
    });
  });

  it('leaves corrections that are no longer in effect alone', () => {
    const withdrawn = correction({ status: 'WITHDRAWN' });
    expect(reconcileCorrections([withdrawn], row({ consultantCode: 'C' })).transitions).toEqual([]);
  });
});

describe('Technical Manager decisions', () => {
  const conflict = correction({ status: 'CONFLICT', conflictExcelValue: 'C' });

  it('keep correction: ACTIVE again with the new Excel value as baseline', () => {
    expect(keepCorrection(conflict).correction).toMatchObject({
      status: 'ACTIVE',
      excelValue: 'C',
    });
  });

  it('accept Excel: RESOLVED (ACCEPT_EXCEL)', () => {
    expect(acceptExcel(conflict).correction).toMatchObject({
      status: 'RESOLVED',
      resolution: 'ACCEPT_EXCEL',
    });
  });

  it('withdraw: only for corrections in effect', () => {
    expect(withdrawCorrection(conflict).correction.status).toBe('WITHDRAWN');
    expect(() => withdrawCorrection(correction({ status: 'RESOLVED' }))).toThrow(
      CorrectionStateError,
    );
    expect(() => keepCorrection(correction({}))).toThrow(CorrectionStateError);
  });
});

describe('assertDatesInOrder', () => {
  const answered = row({ dateSubmitted: '2026-09-10', dateReturned: '2026-09-20' });

  it('refuses a date returned before the date submitted, whichever of the two is corrected', () => {
    expect(() => assertDatesInOrder(answered, 'dateReturned', '2026-09-09')).toThrow(
      ReturnedBeforeSubmittedError,
    );
    expect(() => assertDatesInOrder(answered, 'dateSubmitted', '2026-09-21')).toThrow(
      ReturnedBeforeSubmittedError,
    );
  });

  it('accepts the same day, a blank on either side and every other field', () => {
    assertDatesInOrder(answered, 'dateReturned', '2026-09-10');
    assertDatesInOrder(answered, 'dateSubmitted', null);
    assertDatesInOrder(row({ dateSubmitted: null }), 'dateReturned', '2026-01-01');
    assertDatesInOrder(answered, 'plannedSubmissionDate', '2027-01-01');
  });

  it('checks the effective dates, so a corrected date counts and not the Excel one under it', () => {
    const submittedEarlier = correction({ field: 'dateSubmitted', correctedValue: '2026-09-01' });
    const effective = applyCorrections(answered, KEY, [submittedEarlier]).row;
    assertDatesInOrder(effective, 'dateReturned', '2026-09-05');
    expect(() => assertDatesInOrder(answered, 'dateReturned', '2026-09-05')).toThrow(
      ReturnedBeforeSubmittedError,
    );
  });

  it('leaves a row alone that comes from the Excel the wrong way round', () => {
    const wrong = row({ dateSubmitted: '2026-09-20', dateReturned: '2026-09-10' });
    assertDatesInOrder(wrong, 'remarks', 'x');
    assertDatesInOrder(wrong, 'dateSubmitted', '2026-09-08');
  });
});

describe('validateCorrection', () => {
  it('accepts input columns with a reason and coerces the value', () => {
    expect(validateCorrection('SD', 'consultantCode', ' b ', 'letter')).toEqual({
      field: 'consultantCode',
      value: 'B',
    });
    expect(validateCorrection('MS', 'overdueDays', '', 'returned')).toEqual({
      field: 'overdueDays',
      value: 0,
    });
  });

  it('refuses identity, calculated and custom fields, a blank reason and invalid values', () => {
    expect(() => validateCorrection('SD', 'rev', 1, 'x')).toThrow(FieldNotCorrectableError);
    expect(() => validateCorrection('SD', 'status', 'A', 'x')).toThrow(FieldNotCorrectableError);
    expect(() => validateCorrection('SD', 'Zone Lead', 'x', 'x')).toThrow(FieldNotCorrectableError);
    expect(() => validateCorrection('SD', 'remarks', 'x', '  ')).toThrow(
      CorrectionReasonRequiredError,
    );
    expect(() => validateCorrection('SD', 'dateReturned', '31/02/2026', 'x')).toThrow(
      InvalidCorrectionValueError,
    );
    expect(() => validateCorrection('SD', 'consultantCode', 'Z', 'x')).toThrow(
      InvalidCorrectionValueError,
    );
  });
});
