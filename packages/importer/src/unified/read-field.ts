import type { Cell } from '../sheet-reader';
import type { FieldSpec } from './profile';
import type { FieldValue, RowWarningCode } from './types';
import { parseDate, parseInteger, parseRevision, parseText, parseYesNo, type Parsed } from './values';

export interface FieldRead {
  readonly value: FieldValue;
  readonly warning?: { readonly code: RowWarningCode; readonly message: string };
}

const KEEP_LINES = new Set(['remarks', 'title', 'materialDescription', 'drawingTitle']);

function fallback(spec: FieldSpec): FieldValue {
  return spec.type === 'rev' || spec.field === 'overdueDays' ? 0 : null;
}

function problem<T>(spec: FieldSpec, parsed: Parsed<T>, code: RowWarningCode, kept: FieldValue): FieldRead | null {
  if (parsed.kind === 'formulaError') {
    return { value: fallback(spec), warning: { code: 'FORMULA_ERROR', message: `${spec.header}: formula error ${parsed.error}, treated as blank` } };
  }
  if (parsed.kind === 'invalid') return { value: kept, warning: { code, message: `${spec.header}: ${parsed.reason}` } };
  return null;
}

/** Reads one input (or read-as-is) cell by the field's type: typed value, plus a warning when the cell was unusable. */
export function readField(spec: FieldSpec, cell: Cell, date1904: boolean): FieldRead {
  switch (spec.type) {
    case 'date': {
      const parsed = parseDate(cell, { date1904 });
      return problem(spec, parsed, 'INVALID_DATE', null) ?? { value: parsed.kind === 'value' ? parsed.value : null };
    }
    case 'int': {
      const parsed = parseInteger(cell);
      return problem(spec, parsed, 'INVALID_NUMBER', fallback(spec)) ?? { value: parsed.kind === 'value' ? parsed.value : fallback(spec) };
    }
    case 'rev': {
      const parsed = parseRevision(cell);
      return problem(spec, parsed, 'INVALID_REV', 0) ?? { value: parsed.kind === 'value' ? parsed.value : 0 };
    }
    case 'yesNo': {
      const parsed = parseYesNo(cell);
      const kept = parsed.kind === 'invalid' ? parsed.reason : null;
      return problem(spec, parsed, 'VALUE_NOT_IN_LIST', kept) ?? { value: parsed.kind === 'value' ? parsed.value : null };
    }
    default: {
      const parsed = parseText(cell, KEEP_LINES.has(spec.field));
      return problem(spec, parsed, 'FORMULA_ERROR', null) ?? { value: parsed.kind === 'value' ? parsed.value : null };
    }
  }
}
