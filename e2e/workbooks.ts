import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// Relative on purpose: the root package does not depend on the workspace packages.
import { buildMsSampleWorkbook, buildSdSyntheticWorkbook, buildUnifiedWorkbook, msSampleRows } from '../packages/importer/src/fixtures';
import { UNIFIED_MS_V1 } from '../packages/importer/src/unified/profiles';
import { writePlainWorkbook } from '../packages/importer/src/write-sheets';

export { readExportSheets } from '../packages/importer/src/fixtures';

/** The figures the template's own Dashboard shows for the sample logs (docs/data/fixtures), never retyped here. */
interface Expected {
  readonly kpis: {
    readonly total: number;
    readonly approved: number;
    readonly underReview: number;
    readonly reviseOrRejected: number;
    readonly overdue: number;
    readonly lateVsPlan: number;
    readonly approvalRate: number;
  };
  /** The base of each rate (docs/05 section 10.9): all latest rows, rows with the consultant, rows not submitted. */
  readonly rateBases: {
    readonly total: number;
    readonly withConsultant: number;
    readonly notSubmitted: number;
  };
}

const readExpected = (name: string): Expected =>
  JSON.parse(readFileSync(join(process.cwd(), 'docs', 'data', 'fixtures', name), 'utf8')) as Expected;

/** Report date of the fixtures. */
export const REPORT_DATE = '2026-10-19';

export interface UploadFile {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

export interface SampleLog {
  /** The Project Code in cell C4: the import creates the project. */
  readonly code: string;
  readonly logType: 'SD' | 'MS';
  /** The project name in the file's header: the import names the project after it. */
  readonly name: string;
  readonly expected: Expected;
  readonly file: () => UploadFile;
}

const workbook = (name: string, bytes: Uint8Array): UploadFile => ({
  name,
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: Buffer.from(bytes),
});

/** Generated in memory; no real Excel file is read or committed. */
/** The project name in the Material sample's header (the same file again must not rename the project). */
export const MATERIALS_NAME = 'Sample Project – Mixed-Use Towers (assumption data)';

export const MATERIALS: SampleLog = {
  code: 'i100',
  logType: 'MS',
  name: MATERIALS_NAME,
  expected: readExpected('ms-sample-expected.json'),
  file: () => workbook('i100-material-submittal-log.xlsx', buildMsSampleWorkbook('i100')),
};
export const SHOP_DRAWINGS: SampleLog = {
  code: 'SYN1',
  logType: 'SD',
  name: 'Synthetic SD Fixture',
  expected: readExpected('sd-synthetic-expected.json'),
  file: () => workbook('SYN1-shop-drawing-log.xlsx', buildSdSyntheticWorkbook()),
};

/** "62.5 %" as the app shows it (one decimal). */
export const percentPattern = (fraction: number): RegExp => new RegExp(`${(fraction * 100).toFixed(1).replace('.', '\\.')}\\s?%`);
/** "25 of 40", the second line under a percentage (whole numbers only: "2 of 3" never matches "12 of 31"). */
export const countOfPattern = (count: number, total: number): RegExp => new RegExp(`(^|\\D)${count}\\s+of\\s+${total}(\\D|$)`);

/** A changed input value of one row, as a later version of the Excel file would have it. */
export interface RowChange {
  readonly ref: string;
  readonly field: 'remarks';
  readonly value: string;
}

/** The Material sample under a Project Code (C4) and name, optionally with one value changed in Excel. */
export function materialsLog(code: string, fileName: string, options: { name?: string; change?: RowChange } = {}): UploadFile {
  const { change, name = `Project ${code}` } = options;
  const rows = msSampleRows().map((row) =>
    change !== undefined && row.fields.submittalRef === change.ref ? { ...row, fields: { ...row.fields, [change.field]: change.value } } : row,
  );
  const header = { name, code, client: 'Sample Client', consultant: 'Sample Consultant', mainContractor: 'Innovo Build LLC', reviewDaysRev0: 14, reviewDaysResubmission: 14 };
  return workbook(fileName, buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header, rows }));
}

/** The template as downloaded: Project Code iXXX in C4, which the import refuses. */
export const placeholderLog = (): UploadFile => workbook('material-log-template.xlsx', buildMsSampleWorkbook());

/** An old-format Material log whose columns are recognised: 3 rows, 2 submittals (one has two revisions). */
export function oldFormatMaterials(fileName: string): UploadFile {
  const header = ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'];
  const rows = [
    ['P-1', 0, 'Paint', '2026-08-01', '2026-08-10', 'C'],
    ['P-1', 1, 'Paint', '2026-08-15', '2026-08-25', 'B'],
    ['P-2', 0, 'Tiles', '2026-08-02', '2026-08-12', 'A'],
  ];
  return workbook(fileName, writePlainWorkbook([{ name: 'Log', header, rows }]));
}
