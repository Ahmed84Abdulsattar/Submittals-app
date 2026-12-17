import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// Relative on purpose: the root package does not depend on the workspace packages.
import {
  buildAbSyntheticWorkbook,
  buildLegacyWorkbook,
  buildMsSampleWorkbook,
  buildSdSyntheticWorkbook,
  buildUnifiedWorkbook,
  LEGACY_PROFILES,
  msSampleRows,
  sdSyntheticRows,
} from '../packages/importer/src/fixtures';
import { CATEGORY_MAP_A } from '../packages/importer/src/legacy/category-map-a';
import { CATEGORY_MAP_B } from '../packages/importer/src/legacy/category-map-b';
import { UNIFIED_MS_V1, UNIFIED_SD_V1 } from '../packages/importer/src/unified/profiles';

/** Reference values of the acceptance fixtures (docs/data/fixtures), read from the JSON so they are never retyped. */
interface Kpis {
  total: number;
  approved: number;
  underReview: number;
  reviseOrRejected: number;
  overdue: number;
  lateVsPlan: number;
  approvalRate: number;
}
interface Expected {
  reportDate: string;
  kpis: Kpis;
  rates?: { approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number };
  reviewDays: { rev0: number; resubmission: number };
  monthlyProgress?: { month: string; submitted: number; approved: number; cumulativeApprovalRate: number }[];
  rowsImported: number;
  rowsSkipped: number;
  /** D33: rows with a Ref but a missing mandatory value, held in Rows to review. */
  rowsInReview?: number;
  warningsTotal: number;
  revisionStates: { L: number; S: number; X: number };
  /** Latest rows per canonical discipline code (D48, ADR-0017). */
  latestDisciplineCounts?: Record<string, number>;
}

const readExpected = (name: string): Expected =>
  JSON.parse(readFileSync(join(process.cwd(), 'docs', 'data', 'fixtures', name), 'utf8')) as Expected;

export const MS_EXPECTED = readExpected('ms-sample-expected.json');
export const SD_EXPECTED = readExpected('sd-synthetic-expected.json');
/** Synthetic As Built log (D41, ADR-0015): the Shop Drawing template on sheet "AB Log". */
export const AB_EXPECTED = readExpected('ab-synthetic-expected.json');

/** One of the 9 canonical disciplines (D48, ADR-0017), from the seed file `docs/data/reference/disciplines.csv`. */
export interface CanonicalDiscipline {
  code: string;
  name: string;
  variants: readonly string[];
}

/** The canonical disciplines in file order (Code,Name,Variants,Fallback; variants separated by ";"). */
export const CANONICAL_DISCIPLINES: readonly CanonicalDiscipline[] = readFileSync(
  join(process.cwd(), 'docs', 'data', 'reference', 'disciplines.csv'),
  'utf8',
)
  .split(/\r?\n/)
  .slice(1)
  .filter((line) => line.trim() !== '')
  .map((line) => {
    const [code = '', name = '', variants = ''] = line.split(',');
    return { code: code.trim(), name: name.trim(), variants: variants.split(';').map((v) => v.trim()).filter((v) => v !== '') };
  });

/** The mock API clock is pinned to this instant in every test (report date of the fixtures). */
export const REPORT_DATE = '2026-10-19';

/** Project Codes written in cell C4 of the generated workbooks. */
export const MS_PROJECT_CODE = 'i100';
export const MS_PROJECT_NAME = 'Sample Project';
export const SD_PROJECT_CODE = 'SYN1';
export const SD_PROJECT_NAME = 'Synthetic SD Fixture';
/** The As Built fixture writes its own code and name (ab-synthetic-expected.json "project"); a code no seed project uses. */
export const AB_PROJECT_CODE = 'ABS1';
export const AB_PROJECT_NAME = 'Synthetic AB Fixture';

export interface UploadFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Generated in memory at test time; no real Excel file is read or committed. */
export const msSampleFile = (): UploadFile => ({
  name: 'i100-material-submittal-log.xlsx',
  mimeType: XLSX_MIME,
  buffer: Buffer.from(buildMsSampleWorkbook(MS_PROJECT_CODE)),
});

export const sdSyntheticFile = (): UploadFile => ({
  name: 'SYN1-shop-drawing-log.xlsx',
  mimeType: XLSX_MIME,
  buffer: Buffer.from(buildSdSyntheticWorkbook()),
});

/** The synthetic As Built log (17 rows, 15 imported, 2 held for review), project ABS1. */
export const abSyntheticFile = (): UploadFile => ({
  name: `${AB_PROJECT_CODE}-as-built-log.xlsx`,
  mimeType: XLSX_MIME,
  buffer: Buffer.from(buildAbSyntheticWorkbook({ projectCode: AB_PROJECT_CODE, projectName: AB_PROJECT_NAME })),
});

/** "62.5 %" as the UI shows it (1 decimal, docs/05 section 11); tolerant about the space before the sign. */
export const percentPattern = (fraction: number): RegExp =>
  new RegExp(`${(fraction * 100).toFixed(1).replace('.', '\\.')}\\s?%`);

/** "25 of 40" secondary text under a percentage. */
export const countOfPattern = (count: number, total: number): RegExp => new RegExp(`${count}\\s+of\\s+${total}`);

/** Synthetic Shop Drawing log written for an existing project code (a first unified file for a project that has legacy rows). */
export const sdUnifiedFileFor = (code: string): UploadFile => ({
  name: `${code}-shop-drawing-log.xlsx`,
  mimeType: XLSX_MIME,
  buffer: Buffer.from(
    buildUnifiedWorkbook({
      profile: UNIFIED_SD_V1,
      header: {
        name: 'Palm Court',
        code,
        client: 'Palm Estates',
        consultant: 'Atlas Consultants',
        mainContractor: 'Innovo Build LLC',
        reviewDaysRev0: 14,
        reviewDaysResubmission: 14,
      },
      rows: sdSyntheticRows(),
    }),
  ),
});

/** Anonymised legacy Shop Drawing log of project i121: two submittals, one with two drawings (combined per Ref. + Rev.). */
export function legacySdFile(): UploadFile {
  const profile = LEGACY_PROFILES.find((p) => p.project === 'i121' && p.logType === 'SD');
  if (profile === undefined) throw new Error('No legacy SD profile for i121');
  const category = profile.categoryTracked
    ? ((CATEGORY_MAP_A.i121 ?? CATEGORY_MAP_B.i121 ?? []).find(([, c]) => c !== 'Omitted (MEP)')?.[0] ?? null)
    : null;
  const row = (ref: string, rev: number, drawingNo: string, status: string, submitted = '2026-09-01', returned = '2026-09-10') => ({
    submittalRef: ref,
    rev,
    discipline: 'STR',
    drawingNo,
    dateSubmitted: submitted,
    dateReturned: returned,
    status,
    ...(typeof category === 'string' ? { category } : {}),
  });
  return {
    name: 'i121-legacy-sd-log.xlsx',
    mimeType: XLSX_MIME,
    buffer: Buffer.from(
      buildLegacyWorkbook(profile, [
        row('LEG-1', 0, 'D1', 'C'),
        row('LEG-1', 1, 'D1', 'A', '2026-09-20', '2026-09-25'),
        row('LEG-1', 1, 'D2', 'B', '2026-09-20', '2026-09-25'),
        row('LEG-2', 0, 'D3', 'A'),
      ]),
    ),
  };
}

/** The Material sample with the Remarks of one row set in Excel (used to test sync reconciliation of corrections). */
export function msSampleFileWithRemarks(ref: string, remarks: string): UploadFile {
  const rows = msSampleRows().map((r) => (r.fields.submittalRef === ref ? { ...r, fields: { ...r.fields, remarks } } : r));
  return {
    name: 'i100-material-submittal-log.xlsx',
    mimeType: XLSX_MIME,
    buffer: Buffer.from(
      buildUnifiedWorkbook({
        profile: UNIFIED_MS_V1,
        header: {
          name: 'Sample Project – Mixed-Use Towers (assumption data)',
          code: MS_PROJECT_CODE,
          client: 'Sample Client',
          consultant: 'Sample Consultant',
          mainContractor: 'Innovo Build LLC',
          reviewDaysRev0: 14,
          reviewDaysResubmission: 14,
        },
        rows,
      }),
    ),
  };
}

/** Rate shown with one decimal: the fixtures round to 4 decimals, so accept both neighbours of a rounding edge. */
export function ratePattern(fraction: number): RegExp {
  const shown = new Set([(fraction * 100 - 0.05).toFixed(1), (fraction * 100).toFixed(1), (fraction * 100 + 0.05).toFixed(1)]);
  return new RegExp(`^(${[...shown].map((v) => v.replace('.', '\\.')).join('|')})\\s?%$`);
}

/** ISO date of an Excel serial number. */
export const serialToIso = (serial: number): string => new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10);

/** The code of `longRefSdFile`, one no seed project uses. */
export const LONG_REF_CODE = 'LNG1';
/** 50 characters without a space: the longest references of the real logs. */
export const longRef = (n: number): string => `INN-LNG1-SUB-STR-B2-PODIUM-LEVEL-03-DRAWING-${String(n).padStart(6, '0')}`;

/** A Shop Drawing log of `count` submittals with 50-character references. */
export const longRefSdFile = (count: number): UploadFile => ({
  name: `${LONG_REF_CODE}-shop-drawing-log.xlsx`,
  mimeType: XLSX_MIME,
  buffer: Buffer.from(
    buildUnifiedWorkbook({
      profile: UNIFIED_SD_V1,
      header: {
        name: 'Long Reference Project',
        code: LONG_REF_CODE,
        client: 'Test Client',
        consultant: 'Test Consultant',
        mainContractor: 'Innovo Build LLC',
        reviewDaysRev0: 14,
        reviewDaysResubmission: 14,
      },
      rows: Array.from({ length: count }, (_, i) => {
        const [first] = sdSyntheticRows();
        // Answered without a Date Returned: every row is also something to fix in the Excel.
        return { fields: { ...first?.fields, submittalRef: longRef(i + 1), rev: 0, dateReturned: null, consultantCode: 'B' } };
      }),
    }),
  ),
});
