import { UNIFIED_SD_V1 } from '../unified/profiles';
import { asText, buildUnifiedWorkbook, type FixtureRow, type FixtureValue } from '../unified/write-workbook';

/**
 * The synthetic Shop Drawing log of docs/data/fixtures/sd-synthetic-plan.md (rows 10-52). The template has no sample rows,
 * so this is the SD acceptance fixture; expected results are in sd-synthetic-expected.json. Report date 2026-10-19.
 */
export const SD_SYNTHETIC_REPORT_DATE = '2026-10-19';
export const SD_SYNTHETIC_CUSTOM_HEADER = 'Zone Lead';

type Loc = readonly [string, string, string];
const A1: Loc = ['P01', 'Tower A', 'Zone-01 / B02-GF'];
const B1: Loc = ['P01', 'Tower B', 'Core / L11-L20'];
const B2: Loc = ['P01', 'Tower B', 'Zone-02 / L01-L10'];
const TA: Loc = ['P02', 'Tower A', 'Typical / L04-L20'];
const TB: Loc = ['P02', 'Tower B', 'Typical / L04-L20'];
const LBB: Loc = ['P02', 'Tower B', 'Lobby / GF'];
const LBA: Loc = ['P02', 'Tower A', 'Lobby / GF'];
const EXT: Loc = ['P03 – External', 'External Works', 'Zone-03 / RF'];
const SOUTH: Loc = ['P03 – External', 'Podium', 'South Elevation / L01-L20'];
const WIDE: Loc = ['Project-wide', 'External Works', 'General / ALL'];
const PROJ: Loc = ['Project-wide', 'Project-wide', 'General / ALL'];

type Plan = readonly [
  ref: string, rev: FixtureValue, category: string | null, loc: Loc,
  planned: FixtureValue, submitted: FixtureValue, returned: FixtureValue, code: string | null,
  clearCopy: string | null, overdue: number | null,
];

const REF = 'SYN1-SD-';
const CONCRETE = '1.04 Concrete Works';
const PLASTER = '3.03 Internal Plaster & Wall Finishes';
const CEILINGS = '3.07 Ceilings';
const DOORS = '3.08 Doors & Ironmongery';
const CLADDING = '2.02 External Cladding';
const SOFTSCAPE = '5.04 Softscape';
const INFRA = '5.01 Infrastructure & Utilities';

/** Excel rows 10..52 in order; see the plan for the case each row exercises. */
const PLAN: readonly Plan[] = [
  ['STR-0001', 0, CONCRETE, A1, '2026-01-05', '2026-01-08', '2026-01-20', 'A', null, null],
  ['STR-0002', 0, '1.05 Reinforcement', A1, '2026-01-26', '2026-02-02', '2026-02-16', 'C', null, null],
  ['STR-0002', 1, '1.05 Reinforcement', A1, null, '2026-02-25', '2026-03-04', 'B', null, null],
  ['STR-0003', 0, '1.09 Structural Steel', B1, '2026-02-23', '2026-03-02', '2026-03-16', 'D', null, null],
  ['STR-0003', 1, '1.09 Structural Steel', B1, null, '2026-03-30', '2026-04-06', 'C', null, null],
  ['STR-0003', 2, '1.09 Structural Steel', B1, null, '2026-04-15', '2026-04-20', 'B', 'Y', null],
  ['ARC-0004', 0, '3.04 Tiling', TA, '2026-04-27', '2026-05-04', '2026-05-18', 'B', 'N', null],
  ['ARC-0005', 0, '3.01 Partitions', TA, '2026-05-04', '2026-05-11', '2026-05-25', 'Code 2', null, null],
  ['ARC-0006', 0, CEILINGS, LBB, '2026-05-25', '2026-06-01', '2026-06-10', 'e', null, null],
  ['FAC-0007', 0, '2.01 Curtain Wall, Windows & Glazing', ['P03 – External', 'Tower C', 'North Elevation / L01-L20'], '2026-06-08', '2026-06-15', null, null, null, 112],
  ['FAC-0008', 0, CLADDING, SOUTH, '2026-09-14', '2026-09-20', null, null, null, 15],
  ['FAC-0009', 0, CLADDING, SOUTH, '2026-08-25', '2026-09-01', '2026-09-12', 'C', null, null],
  ['FAC-0009', 1, CLADDING, SOUTH, null, '2026-10-05', null, null, null, 7],
  ['ARC-0010', 0, DOORS, TB, '2026-10-05', '2026-10-10', null, null, null, null],
  ['ARC-0011', 0, DOORS, TB, '2026-09-07', '2026-09-14', '2026-09-30', 'C', null, null],
  ['ARC-0011', 1, DOORS, TB, null, '2026-10-10', null, null, null, 2],
  ['ID-0012', 0, '3.13 FF&E and Furnishings', ['P02', 'Tower A', 'Amenity / L03'], '2026-10-05', null, null, null, null, null],
  ['ID-0013', 0, '3.14 Signage & Wayfinding', LBA, '2026-10-12', null, null, null, null, null],
  ['ID-0014', 0, '3.09 Joinery', LBB, '2026-11-02', null, null, null, null, null],
  ['LAN-0015', 0, '5.03 Hardscape', EXT, '2026-10-19', null, null, null, null, null],
  ['LAN-0016', 0, SOFTSCAPE, EXT, '2026-07-27', '2026-08-03', '2026-08-12', 'TR', null, null],
  ['LAN-0017', 0, '5.05 Irrigation', EXT, '2026-06-24', '2026-07-01', '2026-07-15', 'A', null, null],
  ['LAN-0018', 0, SOFTSCAPE, EXT, '2026-02-23', '2026-03-02', '2026-03-16', 'C', null, null],
  ['LAN-0018', 1, SOFTSCAPE, EXT, null, '2026-04-01', null, 'TR', null, 194],
  ['CIV-0019', 0, INFRA, WIDE, '2026-03-30', '2026-04-06', '2026-04-20', '3', null, null],
  ['CIV-0020', 0, INFRA, WIDE, '2026-04-27', '2026-05-04', '2026-05-18', 'D', null, null],
  ['CIV-0021', 0, '0.02 Coordination & General Drawings', PROJ, '2026-06-29', '2026-07-06', '2026-07-20', '1', null, null],
  ['GEN-0022', 0, '0.01 Site Logistics & Temporary Works', PROJ, '2026-03-09', '2026-03-16', '2026-03-30', '4', null, null],
  ['STR-0023', 0, '1.02 Piling & Foundations', A1, '2026-05-18', '2026-05-25', '2026-06-08', 'W', null, null],
  ['STR-0024', 0, 'Foundations & Piles', A1, '2026-08-25', '2026-09-01', '2026-09-15', 'B', null, null],
  ['ARC-0025', 0, null, TA, '2026-09-01', '2026-09-08', null, null, null, null],
  ['ARC-0026', 0, PLASTER, TA, null, null, null, null, null, null],
  ['ARC-0027', null, PLASTER, TA, '2026-08-26', '2026-09-02', null, null, null, null],
  ['STR-0028', 0, CONCRETE, B2, '2026-07-27', '2026-08-03', '2026-08-17', 'C', null, null],
  ['STR-0028', 0, CONCRETE, B2, null, '2026-09-01', '2026-09-14', 'B', 'Y', null],
  ['ARC-0029', 0, PLASTER, TA, '2026-09-01', '2026-09-08', null, 'Replied by Abdallah', null, 27],
  ['ARC-0030', 'A', CEILINGS, LBB, '2026-09-03', '2026-09-10', '2026-09-17', 'B', 'Y', null],
  ['ARC-0031', 0, CEILINGS, LBA, '2026-09-24', '2026-10-01', null, null, null, null],
  ['ARC-0032', 0, PLASTER, TA, '2026-09-30', null, 12, null, null, null],
  [' ARC-0034 ', asText('0'), '3.05 stone & solid surface ', LBB, '2026-08-10', '2026-08-17', '2026-08-31', ' b ', 'Y', null],
  ['ARC-0033', 0, '3.11 Bathroom Fit-out', TB, '2026-09-08', asText('15/09/2026'), '2026-09-29', 'A', null, null],
  ['ARC-0035', 0, '3.05 Stone & Solid Surface', LBB, '2026-12-01', null, null, null, null, null],
  ['CIV-0036', 0, INFRA, WIDE, '2026-09-15', '2026-09-22', '2026-09-18', 'B', 'Y', null],
];

const ZONE_LEAD: Readonly<Record<number, string>> = { 10: 'Ahmed', 16: 'Sara' };

function toRow(plan: Plan, excelRow: number): FixtureRow {
  const [ref, rev, category, loc, planned, submitted, returned, code, clearCopy, overdue] = plan;
  const lead = ZONE_LEAD[excelRow];
  return {
    fields: {
      submittalRef: ref.startsWith(' ') ? ` ${REF}${ref.trim()} ` : `${REF}${ref}`,
      rev, category, location1: loc[0], location2: loc[1], location3: loc[2],
      plannedSubmissionDate: planned, dateSubmitted: submitted, dateReturned: returned, consultantCode: code,
      clearCopy, overdueDays: overdue, sheetCount: excelRow === 49 ? 'n/a' : null,
    },
    ...(lead === undefined ? {} : { custom: { [SD_SYNTHETIC_CUSTOM_HEADER]: lead } }),
  };
}

export function sdSyntheticRows(): FixtureRow[] {
  return PLAN.map((plan, i) => toRow(plan, 10 + i));
}

/** The synthetic Shop Drawing log as an .xlsx (header cells, Lists and the custom column "Zone Lead" included). */
export function buildSdSyntheticWorkbook(): Uint8Array {
  return buildUnifiedWorkbook({
    profile: UNIFIED_SD_V1,
    header: {
      name: 'Synthetic SD Fixture',
      code: 'SYN1',
      client: 'Synthetic Client',
      consultant: 'Synthetic Consultant',
      mainContractor: 'Synthetic Contractor',
      reviewDaysRev0: 14,
      reviewDaysResubmission: 7,
    },
    rows: sdSyntheticRows(),
    customHeaders: [SD_SYNTHETIC_CUSTOM_HEADER],
  });
}
