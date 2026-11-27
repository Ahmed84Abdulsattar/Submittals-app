import { UNIFIED_AB_V1 } from '../unified/profiles';
import { buildUnifiedWorkbook, type FixtureRow, type FixtureValue } from '../unified/write-workbook';

/**
 * The synthetic As Built log of docs/data/fixtures/ab-synthetic-plan.md (rows 10-26). The As Built template is the Shop
 * Drawing template with the sheet "AB Log" (D41, ADR-0015); expected results are in ab-synthetic-expected.json.
 * Report date 2026-10-19, review days 14 / 7.
 */
export const AB_SYNTHETIC_REPORT_DATE = '2026-10-19';

type Loc = readonly [string, string, string];
const A1: Loc = ['P01', 'Tower A', 'Zone-01 / B02-GF'];
const TA: Loc = ['P02', 'Tower A', 'Typical / L04-L20'];
const LB: Loc = ['P02', 'Tower B', 'Lobby / GF'];
const EXT: Loc = ['P03 – External', 'External Works', 'Zone-03 / RF'];

type Plan = readonly [
  ref: string, rev: FixtureValue, category: string | null, loc: Loc,
  planned: FixtureValue, submitted: FixtureValue, returned: FixtureValue, code: string | null,
  clearCopy: string | null, overdue: number | null,
];

/** Excel rows 10..26 in order; see the plan for the case each row exercises. */
const PLAN: readonly Plan[] = [
  ['STR-0001', 0, '1.04 Concrete Works', A1, '2026-03-02', '2026-03-05', '2026-03-15', 'A', 'Y', null],
  ['STR-0002', 0, '1.05 Reinforcement', A1, '2026-03-09', '2026-03-10', '2026-03-20', 'C', null, null],
  ['STR-0002', 1, '1.05 Reinforcement', A1, null, '2026-04-01', '2026-04-08', 'B', 'Y', null],
  ['ARC-0003', 0, '3.04 Tiling', TA, '2026-04-06', '2026-04-10', '2026-04-20', 'B', 'N', null],
  ['ARC-0004', 0, '3.07 Ceilings', LB, '2026-05-04', '2026-05-06', '2026-05-18', 'Code 2', null, null],
  ['FAC-0005', 0, '2.02 External Cladding', EXT, '2026-06-01', '2026-06-03', '2026-06-15', 'D', null, null],
  ['ARC-0006', 0, '3.08 Doors & Ironmongery', TA, '2026-06-15', '2026-06-20', '2026-07-01', '3', null, null],
  ['LAN-0007', 0, '5.04 Softscape', EXT, '2026-07-06', '2026-07-08', '2026-07-20', 'e', null, null],
  ['CIV-0008', 0, '5.01 Infrastructure & Utilities', EXT, '2026-08-03', '2026-08-05', '2026-08-12', 'TR', null, null],
  ['ARC-0009', 0, '3.01 Partitions', TA, '2026-09-07', '2026-09-14', null, null, null, 21],
  ['STR-0010', 0, '1.09 Structural Steel', A1, '2026-09-21', '2026-09-28', '2026-10-05', 'C', null, null],
  ['STR-0010', 1, '1.09 Structural Steel', A1, null, '2026-10-08', null, null, null, 4],
  ['ID-0011', 0, '3.09 Joinery', LB, '2026-10-05', '2026-10-12', null, null, null, null],
  ['ID-0012', 0, '3.13 FF&E and Furnishings', TA, '2026-10-01', null, null, null, null, null],
  ['ID-0013', 0, '3.14 Signage & Wayfinding', LB, '2026-11-02', null, null, null, null, null],
  ['ARC-0014', 0, null, TA, '2026-09-01', '2026-09-08', null, null, null, null],
  ['ARC-0015', 0, '3.04 Tiling', TA, null, null, null, null, null, null],
];

function toRow(plan: Plan, prefix: string): FixtureRow {
  const [ref, rev, category, loc, planned, submitted, returned, code, clearCopy, overdue] = plan;
  return {
    fields: {
      submittalRef: `${prefix}${ref}`, rev, category, location1: loc[0], location2: loc[1], location3: loc[2],
      title: `As built ${ref}`, subcontractor: ref.startsWith('STR') ? 'Synthetic Structures LLC' : 'Synthetic Finishes LLC',
      plannedSubmissionDate: planned, dateSubmitted: submitted, dateReturned: returned, consultantCode: code,
      clearCopy, overdueDays: overdue,
    },
  };
}

/** The plan's rows with refs `<projectCode>-AB-...`. */
export function abSyntheticRows(projectCode = 'SYN1'): FixtureRow[] {
  return PLAN.map((plan) => toRow(plan, `${projectCode}-AB-`));
}

export interface AbWorkbookOptions {
  /** Log sheet name; default "AB Log" (tests of the tolerant names pass "As-Built Log" etc.). */
  readonly sheetName?: string;
  readonly projectCode?: string;
  readonly projectName?: string;
  /** Only the first n rows of the plan (an older version of the file). */
  readonly rows?: number;
}

/** The synthetic As Built log as an .xlsx (header cells and Lists included). */
export function buildAbSyntheticWorkbook(options: AbWorkbookOptions = {}): Uint8Array {
  const code = options.projectCode ?? 'SYN1';
  return buildUnifiedWorkbook({
    profile: UNIFIED_AB_V1,
    ...(options.sheetName === undefined ? {} : { sheetName: options.sheetName }),
    header: {
      name: options.projectName ?? 'Synthetic AB Fixture',
      code,
      client: 'Synthetic Client',
      consultant: 'Synthetic Consultant',
      mainContractor: 'Synthetic Contractor',
      reviewDaysRev0: 14,
      reviewDaysResubmission: 7,
    },
    rows: abSyntheticRows(code).slice(0, options.rows),
  });
}
