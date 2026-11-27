/**
 * Row warning codes (docs/data/import-mapping.md §10, legacy-import-mapping.md §3). The row is kept and counted.
 * The importer adds most of them while reading cells; the domain rules raise the ones marked "domain".
 */
export type RowWarningCode =
  | 'UNKNOWN_STATUS' // domain: normaliseConsultantCode
  | 'INVALID_REV'
  | 'INVALID_DATE'
  | 'INVALID_NUMBER'
  | 'RETURNED_BEFORE_SUBMITTED'
  | 'FUTURE_DATE'
  | 'DUPLICATE_REF_REV'
  | 'UNKNOWN_CATEGORY' // domain: classificationOf (SD)
  | 'UNKNOWN_MATERIAL_ITEM' // domain: classificationOf (MS)
  | 'UNKNOWN_DISCIPLINE' // domain: classificationOf (a code no discipline or variant matches, ADR-0017)
  | 'LOCATION_NOT_IN_LIST'
  | 'VALUE_NOT_IN_LIST'
  | 'OVERDUE_MISSING' // domain: overdueMissing
  | 'FORMULA_ERROR'
  | 'VALUE_TRUNCATED'
  | 'MIXED_DRAWING_STATUS' // domain: combineDrawingRows
  | 'MIXED_DRAWING_VALUES' // domain: combineDrawingRows
  | 'CORRECTION_CONFLICT'; // domain: reconcileCorrections

export const ROW_WARNING_CODES: readonly RowWarningCode[] = [
  'UNKNOWN_STATUS',
  'INVALID_REV',
  'INVALID_DATE',
  'INVALID_NUMBER',
  'RETURNED_BEFORE_SUBMITTED',
  'FUTURE_DATE',
  'DUPLICATE_REF_REV',
  'UNKNOWN_CATEGORY',
  'UNKNOWN_MATERIAL_ITEM',
  'UNKNOWN_DISCIPLINE',
  'LOCATION_NOT_IN_LIST',
  'VALUE_NOT_IN_LIST',
  'OVERDUE_MISSING',
  'FORMULA_ERROR',
  'VALUE_TRUNCATED',
  'MIXED_DRAWING_STATUS',
  'MIXED_DRAWING_VALUES',
  'CORRECTION_CONFLICT',
];

/** A warning about one row. `row` is the Excel row number when known; `field` the canonical field name. */
export interface RowWarning {
  readonly code: RowWarningCode;
  readonly row: number | null;
  readonly field: string | null;
  readonly message: string;
}
