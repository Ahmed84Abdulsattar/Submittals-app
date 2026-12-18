import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// Relative on purpose: the root package does not depend on the workspace packages.
import { buildMsSampleWorkbook, buildSdSyntheticWorkbook } from '../packages/importer/src/fixtures';

/** The figures the template's own Dashboard shows for the sample logs (docs/data/fixtures), never retyped here. */
interface Expected {
  readonly kpis: {
    readonly total: number;
    readonly approved: number;
    readonly underReview: number;
    readonly reviseOrRejected: number;
    readonly overdue: number;
    readonly approvalRate: number;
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
  readonly expected: Expected;
  readonly file: () => UploadFile;
}

const workbook = (name: string, bytes: Uint8Array): UploadFile => ({
  name,
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: Buffer.from(bytes),
});

/** Generated in memory; no real Excel file is read or committed. */
export const MATERIALS: SampleLog = {
  code: 'i100',
  expected: readExpected('ms-sample-expected.json'),
  file: () => workbook('i100-material-submittal-log.xlsx', buildMsSampleWorkbook('i100')),
};
export const SHOP_DRAWINGS: SampleLog = {
  code: 'SYN1',
  expected: readExpected('sd-synthetic-expected.json'),
  file: () => workbook('SYN1-shop-drawing-log.xlsx', buildSdSyntheticWorkbook()),
};

/** "62.5 %" as the app shows it (one decimal). */
export const percentPattern = (fraction: number): RegExp => new RegExp(`${(fraction * 100).toFixed(1).replace('.', '\\.')}\\s?%`);
/** "25 of 40", the second line under a percentage. */
export const countOfPattern = (count: number, total: number): RegExp => new RegExp(`${count}\\s+of\\s+${total}`);
