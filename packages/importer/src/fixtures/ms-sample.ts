import { UNIFIED_MS_V1 } from '../unified/profiles';
import { buildUnifiedWorkbook, type FixtureRow, type FixtureValue } from '../unified/write-workbook';
import { MS_SAMPLE_FIELDS, MS_SAMPLE_ROWS } from './ms-sample-data';

/** Report date of the acceptance numbers in docs/data/fixtures/ms-sample-expected.json. */
export const MS_SAMPLE_REPORT_DATE = '2026-10-19';

export const MS_SAMPLE_ROW_COUNT = MS_SAMPLE_ROWS.length;

/** The 51 sample rows of the Material template as fixture rows (input columns + cached Overdue Days). */
export function msSampleRows(): FixtureRow[] {
  return MS_SAMPLE_ROWS.map((values) => {
    const fields: Partial<Record<(typeof MS_SAMPLE_FIELDS)[number], FixtureValue>> = {};
    MS_SAMPLE_FIELDS.forEach((field, i) => {
      fields[field] = values[i] ?? null;
    });
    return { fields };
  });
}

/** The Material template sample as an .xlsx (rebuilt from `ms-sample-data.ts`; the real template is never needed). */
export function buildMsSampleWorkbook(code = 'iXXX'): Uint8Array {
  return buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: {
      name: 'Sample Project – Mixed-Use Towers (assumption data)',
      code,
      client: 'Sample Client',
      consultant: 'Sample Consultant',
      mainContractor: 'Innovo Build LLC',
      reviewDaysRev0: 14,
      reviewDaysResubmission: 14,
    },
    rows: msSampleRows(),
  });
}
